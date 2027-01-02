import type { Forest, Tree } from '../../apps/extension/src/newmean/stack/predict.ts';

interface NumericExport {
  features_info: { float_features: { feature_index: number; flat_feature_index: number }[] };
  scale_and_bias: [number, [number]];
  oblivious_trees: { splits: { split_type: string; float_feature_index: number; border: number }[];
    leaf_values: number[] }[];
}

// Keep only numeric splits and leaves. Reject unexpected model layouts
// before writing any file used by the browser.
export function compact(input: NumericExport, width: number): Forest {
  const floats = input.features_info.float_features;
  if (floats.length !== width || floats.some((f, j) => f.feature_index !== j || f.flat_feature_index !== j)) throw new Error();
  const [scale, biases] = input.scale_and_bias;
  const [bias] = biases;
  if (biases.length !== 1 || ![scale, bias].every(Number.isFinite) || !input.oblivious_trees.length) throw new Error();
  const trees = input.oblivious_trees.map(({ splits, leaf_values }): Tree => {
    if (!splits?.length || splits.length > 10 || leaf_values.length !== 2 ** splits.length ||
        !leaf_values.every(Number.isFinite)) throw new Error();
    const features: number[] = [];
    const borders: number[] = [];
    for (const { split_type, float_feature_index: index, border } of splits) {
      if (split_type !== 'FloatFeature' || !Number.isInteger(index) || index < 0 ||
          index >= width || !Number.isFinite(border)) throw new Error();
      features.push(index);
      borders.push(Math.fround(border));
    }
    return [features, borders, leaf_values];
  });
  return { width, bias, scale, trees };
}
