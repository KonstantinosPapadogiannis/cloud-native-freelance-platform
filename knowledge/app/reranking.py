"""Scores query and passage pairs with one of the ONNX cross-encoders pinned in ``models.lock``."""

from pathlib import Path

import numpy as np
from tokenizers import Tokenizer

from app.embedding import BATCH_SIZE, MAX_TOKENS, model_path, open_session


class OnnxReranker:
    def __init__(
        self, model_dir: Path, name: str, max_tokens: int = MAX_TOKENS, batch_size: int = BATCH_SIZE
    ) -> None:
        self._session = open_session(model_dir)
        output = self._session.get_outputs()[0]
        if len(output.shape) != 2 or output.shape[1] != 1:
            raise ValueError(f"{name}: not a reranker, its first output is not one score per pair")
        self._output = output.name
        self._inputs = {i.name for i in self._session.get_inputs()}

        self._tokenizer = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
        self._tokenizer.no_padding()
        # The longer side is cut first, so a long passage leaves the query whole.
        self._tokenizer.enable_truncation(max_tokens, strategy="longest_first")
        self._pad_id = self._tokenizer.token_to_id("<pad>") or 0

        self.name = name
        self.batch_size = batch_size

    def score(self, query: str, passages: list[str]) -> list[float]:
        """The logit of each pair, in the order of ``passages``; higher is more relevant."""
        pairs = [self._tokenizer.encode(query, passage) for passage in passages]
        scores = [0.0] * len(pairs)
        # Pairs of similar length share a batch, which keeps the padding small.
        order = sorted(range(len(pairs)), key=lambda i: len(pairs[i].ids))
        for start in range(0, len(order), self.batch_size):
            batch = order[start : start + self.batch_size]
            for i, score in zip(batch, self._run([pairs[i] for i in batch]), strict=True):
                scores[i] = float(score)
        return scores

    def _run(self, pairs) -> np.ndarray:
        shape = (len(pairs), max(len(pair.ids) for pair in pairs))
        feed = {
            "input_ids": np.full(shape, self._pad_id, dtype=np.int64),
            "attention_mask": np.zeros(shape, dtype=np.int64),
            "token_type_ids": np.zeros(shape, dtype=np.int64),
        }
        for row, pair in enumerate(pairs):
            length = len(pair.ids)
            feed["input_ids"][row, :length] = pair.ids
            feed["attention_mask"][row, :length] = 1
            feed["token_type_ids"][row, :length] = pair.type_ids
        wanted = {name: value for name, value in feed.items() if name in self._inputs}
        return self._session.run([self._output], wanted)[0][:, 0]


def load_reranker(models_dir: Path, name: str) -> OnnxReranker:
    """The model stored as ``<models_dir>/<name>``, where ``name`` is its key in ``models.lock``."""
    return OnnxReranker(model_path(models_dir, name), name)
