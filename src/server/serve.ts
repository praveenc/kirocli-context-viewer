// Placeholder until milestone M3 adds the HTTP server.
export interface ServeOptions {
  port: number;
  kiroHome: string;
  session?: string;
  open: boolean;
}

export async function serve(_o: ServeOptions): Promise<number> {
  process.stderr.write("kcv serve is not built yet. Run `kcv doctor`.\n");
  return 1;
}
