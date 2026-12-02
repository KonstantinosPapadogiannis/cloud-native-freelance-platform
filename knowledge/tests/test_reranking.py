"""``OnnxReranker`` on a toy cross-encoder whose logit can be computed by hand.

The logit is the sum of ``id + 1`` over the tokens the model was given, plus 100 for every token of the
second segment when the model asks for ``token_type_ids``.
"""

import onnx
import pytest
from onnx import TensorProto, helper
from tokenizers import Tokenizer
from tokenizers.models import WordLevel
from tokenizers.pre_tokenizers import Whitespace
from tokenizers.processors import TemplateProcessing

from app.reranking import OnnxReranker, load_reranker

VOCABULARY = ["<pad>", "<s>", "</s>", "[UNK]", "α", "β", "γ"]
IDS = {word: index for index, word in enumerate(VOCABULARY)}


def write_model(directory, segments=False, rank=2):
    (directory / "onnx").mkdir(parents=True)
    tokenizer = Tokenizer(WordLevel(IDS, unk_token="[UNK]"))
    tokenizer.pre_tokenizer = Whitespace()
    tokenizer.add_special_tokens(["<pad>", "<s>", "</s>"])
    tokenizer.post_processor = TemplateProcessing(
        single="<s> $A </s>", pair="<s> $A </s> $B:1 </s>:1", special_tokens=[("<s>", 1), ("</s>", 2)]
    )
    tokenizer.save(str(directory / "tokenizer.json"))

    shape = ["batch", "sequence"]
    names = ["input_ids", "attention_mask", *(["token_type_ids"] if segments else [])]
    nodes = [helper.make_node("Cast", [name], [f"{name}_f"], to=TensorProto.FLOAT) for name in names]
    nodes += [
        helper.make_node("Add", ["input_ids_f", "one"], ["counted"]),
        helper.make_node("Mul", ["counted", "attention_mask_f"], ["masked"]),
    ]
    tokens = "masked"
    if segments:
        nodes += [
            helper.make_node("Mul", ["token_type_ids_f", "hundred"], ["second"]),
            helper.make_node("Add", ["masked", "second"], ["both"]),
        ]
        tokens = "both"
    if rank == 2:
        nodes.append(helper.make_node("ReduceSum", [tokens, "axis"], ["logits"], keepdims=1))
        output = helper.make_tensor_value_info("logits", TensorProto.FLOAT, ["batch", 1])
    else:
        nodes.append(helper.make_node("Unsqueeze", [tokens, "last"], ["logits"]))
        output = helper.make_tensor_value_info("logits", TensorProto.FLOAT, [*shape, 1])
    graph = helper.make_graph(
        nodes,
        "toy",
        [helper.make_tensor_value_info(name, TensorProto.INT64, shape) for name in names],
        [output],
        [
            helper.make_tensor("axis", TensorProto.INT64, [1], [1]),
            helper.make_tensor("last", TensorProto.INT64, [1], [2]),
            helper.make_tensor("one", TensorProto.FLOAT, [1], [1.0]),
            helper.make_tensor("hundred", TensorProto.FLOAT, [1], [100.0]),
        ],
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)], ir_version=9)
    onnx.save(model, str(directory / "onnx/model_int8.onnx"))
    return directory


def logit(*words):
    return sum(IDS[word] + 1 for word in words)


def pair(query, passage):
    return logit("<s>", *query.split(), "</s>", *passage.split(), "</s>")


@pytest.fixture
def model_dir(tmp_path):
    return write_model(tmp_path / "toy")


def test_scores_every_pair_in_the_order_of_the_passages(model_dir):
    reranker = OnnxReranker(model_dir, "toy/reranker", batch_size=2)
    passages = ["γ γ γ γ", "α", "β β"]

    scores = reranker.score("α", passages)

    assert reranker.name == "toy/reranker"
    assert scores == pytest.approx([pair("α", p) for p in passages])


def test_a_long_passage_is_cut_and_the_query_stays_whole(model_dir):
    reranker = OnnxReranker(model_dir, "toy/reranker", max_tokens=8)

    # <s> α β </s> leaves room for three tokens of the passage and the closing one.
    scores = reranker.score("α β", [" ".join(["γ"] * 50)])

    assert scores == pytest.approx([pair("α β", "γ γ γ")])


def test_a_model_that_asks_for_segments_gets_them(tmp_path):
    reranker = OnnxReranker(write_model(tmp_path / "toy", segments=True), "toy/gte")

    # The second segment holds β and the token that closes it.
    assert reranker.score("α", ["β"]) == pytest.approx([pair("α", "β") + 200])


def test_no_passages_give_no_scores(model_dir):
    assert OnnxReranker(model_dir, "toy/reranker").score("α", []) == []


def test_a_model_without_one_score_per_pair_is_refused(tmp_path):
    with pytest.raises(ValueError, match="not a reranker"):
        OnnxReranker(write_model(tmp_path / "toy", rank=3), "toy/embedder")


def test_load_reranker_stays_inside_the_models_directory(tmp_path):
    write_model(tmp_path / "models" / "owner" / "toy")
    write_model(tmp_path / "outside")

    assert load_reranker(tmp_path / "models", "owner/toy").name == "owner/toy"
    for name in ("owner/missing", "../outside"):
        with pytest.raises(LookupError):
            load_reranker(tmp_path / "models", name)
