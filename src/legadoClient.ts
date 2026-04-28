import type { Book, BookChapter, BookProgress, LegadoApiResponse } from "./types";

export function normalizeHttpBase(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("Legado Web 服务地址不能为空");
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(withProtocol);
  if (!url.pathname.endsWith("/")) {
    url.pathname = `${url.pathname}/`;
  }
  return url.toString();
}

export class LegadoClient {
  public readonly httpBase: string;

  public constructor(httpBase: string) {
    this.httpBase = normalizeHttpBase(httpBase);
  }

  public async probe(): Promise<void> {
    await this.getBookshelf();
  }

  public async getBookshelf(): Promise<Book[]> {
    const response = await this.request<Book[]>("getBookshelf");
    if (!response.isSuccess) {
      if (response.errorMsg.includes("还没有添加小说")) {
        return [];
      }
      throw new Error(response.errorMsg || "获取书架失败");
    }
    return response.data;
  }

  public async getChapterList(bookUrl: string): Promise<BookChapter[]> {
    const response = await this.request<BookChapter[]>(
      `getChapterList?url=${encodeURIComponent(bookUrl)}`
    );
    if (!response.isSuccess) {
      throw new Error(response.errorMsg || "获取目录失败");
    }
    return response.data;
  }

  public async getBookContent(bookUrl: string, chapterIndex: number): Promise<string> {
    const response = await this.request<string>(
      `getBookContent?url=${encodeURIComponent(bookUrl)}&index=${chapterIndex}`
    );
    if (!response.isSuccess) {
      throw new Error(response.errorMsg || "获取正文失败");
    }
    return response.data;
  }

  public async saveBookProgress(progress: BookProgress): Promise<void> {
    const response = await this.request<string>("saveBookProgress", {
      method: "POST",
      body: JSON.stringify(progress),
    });
    if (!response.isSuccess) {
      throw new Error(response.errorMsg || "保存阅读进度失败");
    }
  }

  private async request<T>(path: string, init?: RequestInit): Promise<LegadoApiResponse<T>> {
    const response = await fetch(new URL(path, this.httpBase), {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new Error("Legado 返回的不是 JSON 数据");
    }

    if (!isLegadoResponse<T>(payload)) {
      throw new Error("Legado 返回格式不符合 Web API 约定");
    }
    return payload;
  }
}

function isLegadoResponse<T>(payload: unknown): payload is LegadoApiResponse<T> {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "isSuccess" in payload &&
    "errorMsg" in payload &&
    "data" in payload
  );
}
