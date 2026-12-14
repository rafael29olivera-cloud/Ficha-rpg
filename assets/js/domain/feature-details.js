export function applyFeatureDetails(features, details) {
  const detailById = new Map((details || [])
    .filter((entry) => entry?.id && entry?.description)
    .map((entry) => [entry.id, entry.description]));
  return (features || []).map((feature) => {
    const description = detailById.get(feature.id);
    return description ? { ...feature, description } : feature;
  });
}
