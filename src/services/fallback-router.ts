import type { ModelId, ModelRoute } from "../domain/provider";

export function getCandidateModels(route: ModelRoute, override?: ModelId): ModelId[] {
  if (override) {
    return [override];
  }
  return [route.primary, ...route.fallbacks];
}

export function getProviderKey(model: ModelId): string {
  return model.split(":")[0];
}

export function getVendorModelName(model: ModelId): string {
  return model.split(":").slice(1).join(":");
}
