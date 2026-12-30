export interface ActiveBibleContext {
  bookName: string;
  chapter: number;
  excerpt: string;
}

let activeBibleContext: ActiveBibleContext | null = null;

export function setActiveBibleContext(ctx: ActiveBibleContext | null): void {
  activeBibleContext = ctx;
}

export function getActiveBibleContext(): ActiveBibleContext | null {
  return activeBibleContext;
}
