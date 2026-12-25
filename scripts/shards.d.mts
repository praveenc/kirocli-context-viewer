export interface Shard {
  files: string[];
  seconds: number;
}
export function listSpecFiles(root: string): string[];
export function readDurations(root: string): Record<string, number>;
export function assignShards(files: string[], durations: Record<string, number>, n: number): Shard[];
export function planShards(root: string, n: number): Shard[];
