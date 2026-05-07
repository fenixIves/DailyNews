export interface DatabaseHandle {
  kind: "placeholder";
}

export function createDatabaseHandle(): DatabaseHandle {
  return { kind: "placeholder" };
}
