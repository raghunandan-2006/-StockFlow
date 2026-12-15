// F02/F21. Offline API contract only. The version is our index recipe, not an upstream snapshot.
import { requireValid } from "../limits.ts";
import { exchange, object, type Transport } from "../transport.ts";
import { key, type Embedder } from "./embedding.ts";
export const recipe = Object.freeze({
  id: "text-embedding-3-small",
  version: "float384-v1",
  dimensions: 384,
});
export function hosted(send: Transport): Embedder {
  const post = exchange(send);
  return {
    model: recipe,
    async batch(input, model, signal) {
      requireValid(
        key(model) === key(recipe) &&
          input.length > 0 &&
          input.length <= 8 &&
          input.every((t) => t.trim() && t.length <= 640),
      );
      const data = await post(
        "embeddings",
        { model: model.id, input, dimensions: model.dimensions, encoding_format: "float" },
        signal,
      );
      requireValid(
        data.object === "list" &&
          data.model === model.id &&
          Array.isArray(data.data) &&
          data.data.length === input.length,
      );
      const vectors = data.data.map((item: unknown, i) => {
        object(item);
        requireValid(item.object === "embedding" && item.index === i);
        return item.embedding;
      });
      return { model, vectors };
    },
  };
}
