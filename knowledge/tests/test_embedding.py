"""``OnnxEmbedder`` on a toy model whose output can be computed by hand.

The state of each token is ``(token id, 1, 0)``, so pooling shows which tokens the model was given.
"""

import numpy as np
import onnx
import pytest
from onnx import TensorProto, helper
from tokenizers import Tokenizer
from tokenizers.models import WordLevel
from tokenizers.pre_tokenizers import Whitespace
from tokenizers.processors import TemplateProcessing

from app.embedding import OnnxEmbedder, load_embedder
from app.main import keep_one

VOCABULARY = ["<pad>", "<s>", "</s>", "[UNK]", "query", "passage", ":", "α", "β", "γ"]
IDS = {word: index for index, word in enumerate(VOCABULARY)}


def write_model(directory, rank=3):
    (directory / "onnx").mkdir(parents=True)
    tokenizer = Tokenizer(WordLevel(IDS, unk_token="[UNK]"))
    tokenizer.pre_tokenizer = Whitespace()
    tokenizer.add_special_tokens(["<pad>", "<s>", "</s>"])
    tokenizer.post_processor = TemplateProcessing(single="<s> $A </s>", special_tokens=[("<s>", 1), ("</s>", 2)])
    tokenizer.enable_truncation(3)  # whatever the file says, the embedder decides
    tokenizer.save(str(directory / "tokenizer.json"))

    shape = ["batch", "sequence"]
    nodes = [
        helper.make_node("Cast", ["input_ids"], ["ids"], to=TensorProto.FLOAT),
        helper.make_node("Cast", ["attention_mask"], ["mask"], to=TensorProto.FLOAT),
        helper.make_node("Unsqueeze", ["ids", "axis"], ["id_column"]),
        # Padding positions get states too; only the pooling may leave them out.
        helper.make_node("Add", ["id_column", "one"], ["shifted"]),
        helper.make_node("Sub", ["shifted", "id_column"], ["ones"]),
        helper.make_node("Sub", ["ones", "ones"], ["zeros"]),
        helper.make_node("Concat", ["id_column", "ones", "zeros"], ["states"], axis=2),
    ]
    output = helper.make_tensor_value_info("states", TensorProto.FLOAT, [*shape, 3])
    if rank == 2:
        nodes.append(helper.make_node("ReduceSum", ["ids", "axis_one"], ["scores"], keepdims=1))
        output = helper.make_tensor_value_info("scores", TensorProto.FLOAT, ["batch", 1])
    graph = helper.make_graph(
        nodes,
        "toy",
        [helper.make_tensor_value_info(name, TensorProto.INT64, shape) for name in ("input_ids", "attention_mask")],
        [output],
        [
            helper.make_tensor("axis", TensorProto.INT64, [1], [2]),
            helper.make_tensor("axis_one", TensorProto.INT64, [1], [1]),
            helper.make_tensor("one", TensorProto.FLOAT, [1], [1.0]),
        ],
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)], ir_version=9)
    onnx.save(model, str(directory / "onnx/model_int8.onnx"))
    return directory


def unit(*values):
    vector = np.array(values, dtype=np.float32)
    return vector / np.linalg.norm(vector)


def mean_of(*words):
    return unit(sum(IDS[word] for word in words) / len(words), 1, 0)


@pytest.fixture
def model_dir(tmp_path):
    return write_model(tmp_path / "toy")


def test_other_models_take_the_first_token_without_prefix(model_dir):
    embedder = OnnxEmbedder(model_dir, "toy/bge")

    vectors = embedder.embed(["α β"], "query")

    assert (embedder.name, embedder.dimension, vectors.dtype) == ("toy/bge", 3, np.float32)
    assert vectors[0] == pytest.approx(unit(IDS["<s>"], 1, 0))


@pytest.mark.parametrize("kind", ["query", "passage"])
def test_e5_adds_the_prefix_and_takes_the_mean(model_dir, kind):
    embedder = OnnxEmbedder(model_dir, "toy/multilingual-e5-base")

    vectors = embedder.embed(["α β"], kind)

    assert vectors[0] == pytest.approx(mean_of("<s>", kind, ":", "α", "β", "</s>"))


def test_padding_and_batching_change_nothing_and_keep_the_order(model_dir):
    embedder = OnnxEmbedder(model_dir, "toy/e5", batch_size=2)
    texts = ["γ γ γ γ γ", "α", "β β", "α β γ", "γ"]

    together = embedder.embed(texts, "passage")

    assert together.shape == (5, 3)
    for text, vector in zip(texts, together):
        assert vector == pytest.approx(embedder.embed([text], "passage")[0])


def test_default_runs_one_text_per_model_call_whatever_the_list(model_dir, monkeypatch):
    # The int8 models quantize per call, so a text's vector depends on its batch. The toy model cannot show
    # that, so this pins the cause: no call ever holds two texts.
    embedder = OnnxEmbedder(model_dir, "toy/bge")
    widths = []
    run = embedder._run
    monkeypatch.setattr(embedder, "_run", lambda sequences: widths.append(len(sequences)) or run(sequences))
    texts = ["γ γ γ", "α", "β β", "α β γ", "γ"]

    together = embedder.embed(texts, "passage")
    reversed_order = embedder.embed(texts[::-1], "passage")

    assert embedder.batch_size == 1
    assert widths == [1] * 10
    assert (together == reversed_order[::-1]).all()


def test_long_text_is_cut_to_the_limit_and_keeps_the_end_token(model_dir):
    embedder = OnnxEmbedder(model_dir, "toy/e5", max_tokens=6)

    vectors = embedder.embed(["α α β β β"], "query")

    assert vectors[0] == pytest.approx(mean_of("<s>", "query", ":", "α", "α", "</s>"))


def test_count_tokens_is_the_whole_passage_as_the_model_sees_it(model_dir):
    text = "α β γ α β γ"

    assert OnnxEmbedder(model_dir, "toy/bge", max_tokens=4).count_tokens(text) == 8
    assert OnnxEmbedder(model_dir, "toy/e5", max_tokens=4).count_tokens(text) == 10


def test_default_limit_is_512_tokens(model_dir):
    assert OnnxEmbedder(model_dir, "toy/bge").max_tokens == 512


def test_embedder_carries_the_version_that_names_how_its_vectors_are_made(model_dir):
    assert OnnxEmbedder(model_dir, "toy/bge").version == "b1"


def test_no_texts_give_no_vectors(model_dir):
    assert OnnxEmbedder(model_dir, "toy/bge").embed([], "passage").shape == (0, 3)


def test_model_without_token_states_is_refused(tmp_path):
    with pytest.raises(ValueError, match="token states"):
        OnnxEmbedder(write_model(tmp_path / "reranker", rank=2), "toy/reranker")


def test_load_embedder_finds_a_model_by_its_name(tmp_path):
    write_model(tmp_path / "models/org/toy")

    assert load_embedder(tmp_path / "models", "org/toy").name == "org/toy"


@pytest.mark.parametrize("name", ["org/missing", "", "../outside", "org"])
def test_load_embedder_refuses_unknown_names(tmp_path, name):
    write_model(tmp_path / "models/org/toy")
    write_model(tmp_path / "outside")

    with pytest.raises(LookupError):
        load_embedder(tmp_path / "models", name)


def test_the_service_holds_only_the_last_model(tmp_path):
    write_model(tmp_path / "org/one")
    write_model(tmp_path / "org/two")
    get = keep_one(tmp_path)

    first = get("org/one")

    assert get("org/one") is first
    assert get("org/two").name == "org/two"
    assert get("org/one") is not first
