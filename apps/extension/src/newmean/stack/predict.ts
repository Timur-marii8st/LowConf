// CatBoost binary Logloss, numeric features, symmetric trees only. Index
// order follows the native evaluator: the root is the least significant bit.
export type Tree = [number[], number[], number[]];
export interface Forest {
  width: number;
  bias: number;
  scale: number;
  trees: Tree[];
}

const checked = new WeakSet<Forest>();

// Generated constants are immutable in use. Validate the complete forest
// once, including branches that an individual prediction does not visit.
function verify(model: Forest) {
  if (!Number.isInteger(model.width) || model.width <= 0 ||
      !Number.isFinite(model.bias) || !Number.isFinite(model.scale) || !model.trees.length) throw new Error();
  for (const [features, borders, leaves] of model.trees) {
    if (!features.length || features.length > 10 || borders.length !== features.length ||
        leaves.length !== 2 ** features.length || !Array.from(leaves).every(Number.isFinite) ||
        !Array.from(borders).every(Number.isFinite) ||
        Array.from(features).some(f => !Number.isInteger(f) || f < 0 || f >= model.width)) throw new Error();
  }
  checked.add(model);
}

export function evaluateForest(model: Forest, row: number[]) {
  if (!checked.has(model)) verify(model);
  if (row.length !== model.width || !row.every(Number.isFinite) || !model.trees.length) throw new Error();
  let sum = 0;
  for (const [features, borders, leaves] of model.trees) {
    let index = 0;
    for (let d = 0; d < features.length; d++) {
      if (Math.fround(row[features[d]!]!) > borders[d]!) index |= 1 << d;
    }
    sum += leaves[index]!;
  }
  const logit = model.bias + model.scale * sum;
  if (!Number.isFinite(logit)) throw new Error();
  return 1 / (1 + Math.exp(-logit));
}
