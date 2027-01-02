import { expect, it } from 'vitest';
import { evaluateForest, type Forest } from './predict';
import { compact } from '../../../../../tools/stack/export';

const numeric = {
  features_info: { float_features: [0, 1].map(index => ({ feature_index: index, flat_feature_index: index })) },
  scale_and_bias: [2, [-1]] as [number, [number]],
  oblivious_trees: [{
    splits: [1, 0].map(index => ({ split_type: 'FloatFeature', float_feature_index: index, border: 0.1 })),
    leaf_values: [-2, 0, 1, 2],
  }],
};

it('uses native float32 comparisons, leaf order, scale and bias', () => {
  const model = compact(numeric, 2);
  for (const [j, value] of [-5, -1, 1, 3].entries()) {
    const row = [j & 2 ? 0.2 : 0.1, j & 1 ? 0.2 : 0.1000000001];
    expect(evaluateForest(model, row)).toBeCloseTo(1 / (1 + Math.exp(-value)), 12);
  }
});

it('rejects incompatible export schemas and invalid predictions', () => {
  const input = structuredClone(numeric);
  const model = compact(input, 2);
  expect(() => compact(input, 3)).toThrow();
  input.oblivious_trees[0]!.splits[0]!.split_type = 'OnlineCtr';
  expect(() => compact(input, 2)).toThrow();
  for (const row of [[0], [1, Infinity], [NaN, 1]]) expect(() => evaluateForest(model, row)).toThrow();
  expect(() => evaluateForest({ ...model, trees: [[[3], [0.1], [1, 2]]] }, [0, 0])).toThrow();
  expect(() => evaluateForest({ ...model, trees: [[[0], [], [1, 2]]] }, [0, 0])).toThrow();
  const bad: Forest = { ...model, trees: [[[0], [0.1], [1]]] };
  expect(() => evaluateForest(bad, [1, 1])).toThrow();
});
