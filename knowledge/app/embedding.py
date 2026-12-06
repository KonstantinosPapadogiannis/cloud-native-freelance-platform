"""Turns texts into unit vectors with one of the ONNX models pinned in ``models.lock``."""

import hashlib
import os
from pathlib import Path
from typing import Literal, Protocol

import numpy as np
from tokenizers import Tokenizer

Kind = Literal["query", "passage"]

# The models accept more, but memory grows with the square of the length and the service has 3 GB.
MAX_TOKENS = 512
# The reranker batches by this.
BATCH_SIZE = 4
# One text per model call. The int8 models quantize activations per call, so a text's vector depends on
# what shares its batch (cosine down to 0.965 in bge-m3 between a text alone and in a batch of 4). With one
# text per call the vector depends on the text alone, and re-ingesting an unchanged corpus rebuilds it exactly.
EMBED_BATCH_SIZE = 1
# Part of the identity of a build. Change it whenever a change in how vectors are made (batching, pooling,
# quantization, tokenizer) changes them while the model name and the corpus stay the same: the next ingest
# then rebuilds the index instead of reusing vectors made the old way. "b1" = one text per model call.
EMBED_VERSION = "b1"


class Embedder(Protocol):
    name: str
    # See EMBED_VERSION.
    version: str
    dimension: int
    # Longer texts are cut off, so chunks are split to fit.
    max_tokens: int

    def count_tokens(self, text: str) -> int:
        """Tokens the model would see for ``text`` as a passage, before any cut."""

    def embed(self, texts: list[str], kind: Kind) -> np.ndarray:
        """One unit vector of ``dimension`` per text, as rows."""


class OnnxEmbedder:
    def __init__(
        self, model_dir: Path, name: str, max_tokens: int = MAX_TOKENS, batch_size: int = EMBED_BATCH_SIZE
    ) -> None:
        self._session = open_session(model_dir)
        output = self._session.get_outputs()[0]
        if len(output.shape) != 3:
            raise ValueError(f"{name}: not an embedding model, its first output has no token states")
        self._output = output.name

        self._tokenizer = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
        self._tokenizer.no_truncation()
        self._tokenizer.no_padding()
        self._pad_id = self._tokenizer.token_to_id("<pad>") or 0

        # E5 was trained with a prefix per side and mean pooling; bge-m3 and gte use the first token.
        self._is_e5 = "e5" in name.lower()
        self.name = name
        self.version = EMBED_VERSION
        self.dimension: int = output.shape[2]
        self.max_tokens = max_tokens
        self.batch_size = batch_size

    def count_tokens(self, text: str) -> int:
        return len(self._encode(text, "passage"))

    def embed(self, texts: list[str], kind: Kind) -> np.ndarray:
        encoded = [self._cut(self._encode(text, kind)) for text in texts]
        vectors = np.empty((len(texts), self.dimension), dtype=np.float32)
        # Texts of similar length share a batch, which keeps the padding small.
        order = sorted(range(len(texts)), key=lambda i: len(encoded[i]))
        for start in range(0, len(order), self.batch_size):
            batch = order[start : start + self.batch_size]
            vectors[batch] = self._run([encoded[i] for i in batch])
        return vectors

    def _encode(self, text: str, kind: Kind) -> list[int]:
        prefix = f"{kind}: " if self._is_e5 else ""
        return self._tokenizer.encode(prefix + text).ids

    def _cut(self, ids: list[int]) -> list[int]:
        if len(ids) <= self.max_tokens:
            return ids
        # The last token closes the sequence and stays.
        return [*ids[: self.max_tokens - 1], ids[-1]]

    def _run(self, sequences: list[list[int]]) -> np.ndarray:
        width = max(map(len, sequences))
        input_ids = np.full((len(sequences), width), self._pad_id, dtype=np.int64)
        mask = np.zeros_like(input_ids)
        for row, ids in enumerate(sequences):
            input_ids[row, : len(ids)] = ids
            mask[row, : len(ids)] = 1
        states = self._session.run([self._output], {"input_ids": input_ids, "attention_mask": mask})[0]
        if self._is_e5:
            pooled = (states * mask[:, :, None]).sum(axis=1) / mask.sum(axis=1, keepdims=True)
        else:
            pooled = states[:, 0]
        return _normalise(pooled)


class FakeEmbedder:
    """Deterministic vectors derived from a hash of the text, for tests."""

    def __init__(
        self, dimension: int = 8, name: str = "fake", max_tokens: int = MAX_TOKENS, version: str = "fake-1"
    ) -> None:
        self.dimension = dimension
        self.name = name
        self.version = version
        self.max_tokens = max_tokens

    def count_tokens(self, text: str) -> int:
        return len(text.split())

    def embed(self, texts: list[str], kind: Kind) -> np.ndarray:
        vectors = np.empty((len(texts), self.dimension), dtype=np.float32)
        for row, text in enumerate(texts):
            seed = int.from_bytes(hashlib.sha256(text.encode()).digest())
            vectors[row] = np.random.default_rng(seed).standard_normal(self.dimension)
        return _normalise(vectors)


def load_embedder(models_dir: Path, name: str) -> OnnxEmbedder:
    """The model stored as ``<models_dir>/<name>``, where ``name`` is its key in ``models.lock``."""
    return OnnxEmbedder(model_path(models_dir, name), name)


def model_path(models_dir: Path, name: str) -> Path:
    """The directory of model ``name``; a name that is unknown or leads outside raises ``LookupError``."""
    root = models_dir.resolve()
    model_dir = (root / name).resolve()
    if not model_dir.is_relative_to(root) or not (model_dir / "tokenizer.json").is_file():
        raise LookupError(f"unknown model: {name}")
    return model_dir


def open_session(model_dir: Path):
    """An ONNX Runtime session on the int8 weights of ``model_dir``, or on ``model.onnx`` without them."""
    # onnxruntime's Linux builds report to Microsoft unless this is set before the library is loaded.
    os.environ.setdefault("ORT_DISABLE_TELEMETRY", "1")
    import onnxruntime

    options = onnxruntime.SessionOptions()
    # The arena keeps the memory of the largest batch resident for the life of the process.
    options.enable_cpu_mem_arena = False
    weights = model_dir / "onnx" / "model_int8.onnx"
    if not weights.is_file():
        weights = weights.with_name("model.onnx")
    return onnxruntime.InferenceSession(str(weights), options, providers=["CPUExecutionProvider"])


def _normalise(vectors: np.ndarray) -> np.ndarray:
    return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)
