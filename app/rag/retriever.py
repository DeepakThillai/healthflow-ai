"""
Lightweight local RAG retriever. TF-IDF + cosine similarity over the
markdown knowledge base chunks — deliberately not embeddings-API-based,
per the "don't over-engineer RAG" constraint. Good enough for a small,
static operational-policy knowledge base.
"""
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.rag.loader import load_chunks


class Retriever:
    def __init__(self):
        self.chunks = load_chunks()
        self.vectorizer = TfidfVectorizer(stop_words="english")
        if self.chunks:
            corpus = [c["text"] for c in self.chunks]
            self.matrix = self.vectorizer.fit_transform(corpus)
        else:
            self.matrix = None

    def retrieve(self, query: str, top_k: int = 4) -> list[dict]:
        if not self.chunks or self.matrix is None or not query.strip():
            return []
        query_vec = self.vectorizer.transform([query])
        scores = cosine_similarity(query_vec, self.matrix)[0]
        ranked = sorted(
            zip(self.chunks, scores), key=lambda x: x[1], reverse=True
        )
        results = []
        for chunk, score in ranked[:top_k]:
            if score <= 0:
                continue
            results.append({
                "source": chunk["source"],
                "title": chunk["title"],
                "text": chunk["text"],
                "score": round(float(score), 4),
            })
        return results


# Singleton — knowledge base is small and static, load once per process
_retriever: Retriever | None = None


def get_retriever() -> Retriever:
    global _retriever
    if _retriever is None:
        _retriever = Retriever()
    return _retriever
