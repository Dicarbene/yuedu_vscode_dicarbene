import * as vscode from "vscode";
import { LegadoClient } from "./legadoClient";
import { chapterToPlainText, clampOffset, getSnippet } from "./text";
import type { Book, BookChapter, ReaderSnapshot } from "./types";

const STORAGE_KEY = "yuedu.reader.snapshot";
const HELLO_WORLD_LABELS = [
  "Hello, World!",
  "你好，世界！",
  "こんにちは、世界！",
  "안녕하세요, 세계!",
  "Bonjour le monde !",
  "Hola, mundo!",
  "Hallo, Welt!",
  "Ciao, mondo!",
  "Olá, mundo!",
];

export class ReaderController implements vscode.Disposable {
  private statusBar: vscode.StatusBarItem;
  private client: LegadoClient | undefined;
  private book: Book | undefined;
  private chapters: BookChapter[] = [];
  private chapterText = "";
  private chapterIndex = 0;
  private offset = 0;
  private autoTurnTimer: NodeJS.Timeout | undefined;
  private paused = false;
  private hidden = false;
  private stealthText: string | undefined;
  private disposables: vscode.Disposable[] = [];

  public constructor(private readonly context: vscode.ExtensionContext) {
    this.statusBar = this.createStatusBar();
    this.statusBar.command = "yuedu.nextSnippet";
    this.statusBar.tooltip = "yuedu: 点击下一页。命令面板可选择书籍、章节或切换自动翻页。";
    this.disposables.push(this.statusBar);
  }

  public async restore(): Promise<void> {
    const snapshot = this.context.globalState.get<ReaderSnapshot>(STORAGE_KEY);
    const configuredBase = getConfig().get<string>("httpBase");
    const httpBase = snapshot?.httpBase || configuredBase;
    if (!httpBase) {
      this.renderIdle();
      return;
    }

    this.client = new LegadoClient(httpBase);
    if (!snapshot) {
      this.renderIdle();
      return;
    }

    this.book = snapshot.book;
    this.chapterIndex = snapshot.chapterIndex;
    this.offset = snapshot.offset;
    try {
      await this.loadChapters();
      await this.loadChapter(this.chapterIndex, this.offset);
      this.render();
    } catch {
      this.renderIdle();
    }
  }

  public async connect(): Promise<void> {
    const current = getConfig().get<string>("httpBase", "http://127.0.0.1:1234/");
    const input = await vscode.window.showInputBox({
      title: "连接 Legado Web 服务",
      prompt: "输入阅读 App Web 服务地址",
      value: current,
      placeHolder: "http://192.168.1.23:1234/",
      ignoreFocusOut: true,
    });
    if (!input) {
      return;
    }

    const client = new LegadoClient(input);
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: "yuedu: 连接 Legado..." },
      async () => client.probe()
    );
    this.client = client;
    await getConfig().update("httpBase", client.httpBase, vscode.ConfigurationTarget.Global);
    vscode.window.showInformationMessage(`yuedu 已连接：${client.httpBase}`);
    this.renderIdle();
  }

  public async pickBook(): Promise<void> {
    const client = await this.ensureClient();
    const books = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: "yuedu: 读取书架..." },
      () => client.getBookshelf()
    );

    if (books.length === 0) {
      vscode.window.showWarningMessage("Legado 书架为空");
      return;
    }

    const selected = await vscode.window.showQuickPick(
      books
        .slice()
        .sort((a, b) => b.durChapterTime - a.durChapterTime)
        .map((book) => ({
          label: book.name,
          description: book.author,
          detail: book.latestChapterTitle || book.originName,
          book,
        })),
      { title: "选择一本书", matchOnDescription: true, matchOnDetail: true }
    );
    if (!selected) {
      return;
    }

    this.book = selected.book;
    this.chapterIndex = Math.max(0, selected.book.durChapterIndex || 0);
    this.offset = Math.max(0, selected.book.durChapterPos || 0);
    await this.loadChapters();
    await this.loadChapter(this.chapterIndex, this.offset);
    await this.persist();
    this.paused = false;
    this.hidden = false;
    this.render();
  }

  public async nextSnippet(): Promise<void> {
    this.resumeReadingView();
    if (!this.book) {
      await this.pickBook();
      return;
    }
    const length = getSnippetLength();
    if (this.offset + length >= this.chapterText.length) {
      await this.nextChapter();
      return;
    }
    this.offset = clampOffset(this.chapterText, this.offset + length);
    await this.afterPositionChange();
  }

  public async previousSnippet(): Promise<void> {
    this.resumeReadingView();
    if (!this.book) {
      await this.pickBook();
      return;
    }
    this.offset = Math.max(0, this.offset - getSnippetLength());
    await this.afterPositionChange();
  }

  public async nextChapter(): Promise<void> {
    this.resumeReadingView();
    if (!this.book) {
      await this.pickBook();
      return;
    }
    if (this.chapterIndex >= this.chapters.length - 1) {
      vscode.window.showInformationMessage("已经是最后一章");
      return;
    }
    await this.loadChapter(this.chapterIndex + 1, 0);
    await this.afterPositionChange();
  }

  public async previousChapter(): Promise<void> {
    this.resumeReadingView();
    if (!this.book) {
      await this.pickBook();
      return;
    }
    if (this.chapterIndex <= 0) {
      vscode.window.showInformationMessage("已经是第一章");
      return;
    }
    await this.loadChapter(this.chapterIndex - 1, 0);
    await this.afterPositionChange();
  }

  public bossKey(): void {
    this.stopAutoTurn();
    this.stealthText = pickHelloWorld();
    this.paused = true;
    this.hidden = false;
    this.render();
  }

  public async jumpToPage(): Promise<void> {
    this.resumeReadingView();
    const page = Math.floor(getConfig().get<number>("jumpPage", 0));
    if (page < 1) {
      vscode.window.showWarningMessage("请先设置 yuedu.jumpPage，或运行 yuedu: 设置跳转页");
      return;
    }

    if (!this.book) {
      await this.pickBook();
      if (!this.book) {
        return;
      }
    }

    if (this.chapters.length === 0) {
      await this.loadChapters();
    }
    if (!this.chapterText) {
      await this.loadChapter(this.chapterIndex, this.offset);
    }

    const length = getSnippetLength();
    const maxPage = Math.max(1, Math.ceil(this.chapterText.length / length));
    const safePage = Math.max(1, Math.min(page, maxPage));
    this.offset = clampOffset(this.chapterText, (safePage - 1) * length);
    await this.afterPositionChange();

    if (safePage !== page) {
      vscode.window.showInformationMessage(`yuedu: 已跳到本章最后一页 ${safePage}`);
    }
  }

  public async setJumpPage(): Promise<void> {
    const configured = getConfig().get<number>("jumpPage", 0);
    const current = this.book ? this.getCurrentPage() : Math.max(1, configured);
    const input = await vscode.window.showInputBox({
      title: "设置跳转页",
      prompt: "输入 Ctrl+Alt+; 要跳转到的页码。输入 0 可关闭跳转快捷键。",
      value: String(current),
      placeHolder: "例如 12",
      ignoreFocusOut: true,
      validateInput: (value) => {
        const page = Number(value);
        if (!Number.isInteger(page) || page < 0) {
          return "请输入 0 或正整数页码";
        }
        return undefined;
      },
    });
    if (input === undefined) {
      return;
    }

    const page = Number(input);
    await getConfig().update("jumpPage", page, vscode.ConfigurationTarget.Global);
    vscode.window.showInformationMessage(page > 0 ? `yuedu: 跳转页已设置为 ${page}` : "yuedu: 跳转快捷键已关闭");
  }

  public toggleAutoTurn(): void {
    if (this.autoTurnTimer) {
      this.stopAutoTurn();
      vscode.window.showInformationMessage("yuedu 自动翻页已关闭");
      return;
    }

    const seconds = getConfig().get<number>("autoTurnSeconds", 8);
    this.autoTurnTimer = setInterval(() => {
      this.nextSnippet().then(undefined, (error: unknown) => {
        vscode.window.showWarningMessage(error instanceof Error ? error.message : String(error));
        this.stopAutoTurn();
      });
    }, Math.max(2, seconds) * 1000);
    vscode.window.showInformationMessage(`yuedu 自动翻页已开启：${seconds} 秒`);
  }

  public pause(): void {
    this.stealthText = undefined;
    this.paused = true;
    this.hidden = false;
    this.render();
  }

  public resume(): void {
    this.stealthText = undefined;
    this.paused = false;
    this.hidden = false;
    this.render();
  }

  public hide(): void {
    this.hidden = true;
    this.statusBar.hide();
  }

  public showCurrent(): void {
    this.hidden = false;
    this.render();
  }

  public dispose(): void {
    this.stopAutoTurn();
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
  }

  private createStatusBar(): vscode.StatusBarItem {
    const config = getConfig();
    const alignment =
      config.get<string>("statusAlignment", "left") === "right"
        ? vscode.StatusBarAlignment.Right
        : vscode.StatusBarAlignment.Left;
    return vscode.window.createStatusBarItem(alignment, config.get<number>("statusPriority", 99));
  }

  private async ensureClient(): Promise<LegadoClient> {
    if (this.client) {
      return this.client;
    }
    const httpBase = getConfig().get<string>("httpBase", "http://127.0.0.1:1234/");
    this.client = new LegadoClient(httpBase);
    return this.client;
  }

  private async loadChapters(): Promise<void> {
    if (!this.book) {
      throw new Error("还没有选择书籍");
    }
    const client = await this.ensureClient();
    this.chapters = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: "yuedu: 读取目录..." },
      () => client.getChapterList(this.book!.bookUrl)
    );
    if (this.chapters.length === 0) {
      throw new Error("目录为空");
    }
  }

  private async loadChapter(chapterIndex: number, offset: number): Promise<void> {
    if (!this.book) {
      throw new Error("还没有选择书籍");
    }
    const client = await this.ensureClient();
    const safeIndex = Math.max(0, Math.min(chapterIndex, this.chapters.length - 1));
    const raw = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: "yuedu: 读取正文..." },
      () => client.getBookContent(this.book!.bookUrl, safeIndex)
    );
    this.chapterIndex = safeIndex;
    this.chapterText = chapterToPlainText(raw);
    this.offset = clampOffset(this.chapterText, offset);
  }

  private async afterPositionChange(): Promise<void> {
    await this.persist();
    this.render();
    if (getConfig().get<boolean>("saveProgress", true)) {
      await this.saveProgress();
    }
  }

  private async saveProgress(): Promise<void> {
    if (!this.book) {
      return;
    }
    const client = await this.ensureClient();
    const title = this.chapters[this.chapterIndex]?.title || this.book.durChapterTitle || "";
    await client.saveBookProgress({
      name: this.book.name,
      author: this.book.author,
      durChapterIndex: this.chapterIndex,
      durChapterPos: this.offset,
      durChapterTime: Date.now(),
      durChapterTitle: title,
    });
  }

  private async persist(): Promise<void> {
    if (!this.client || !this.book) {
      return;
    }
    await this.context.globalState.update(STORAGE_KEY, {
      httpBase: this.client.httpBase,
      book: this.book,
      chapterIndex: this.chapterIndex,
      offset: this.offset,
    } satisfies ReaderSnapshot);
  }

  private renderIdle(): void {
    this.statusBar.text = "$(book) yuedu";
    this.statusBar.tooltip = "yuedu: 点击选择 Legado 书架书籍";
    this.statusBar.command = "yuedu.pickBook";
    this.statusBar.show();
  }

  private render(): void {
    if (this.hidden) {
      this.statusBar.hide();
      return;
    }

    if (this.paused) {
      this.statusBar.text = this.stealthText || getConfig().get<string>("stealthLabel", "$(sync~spin) Indexing");
      this.statusBar.tooltip = "yuedu 已暂停";
      this.statusBar.command = "yuedu.resume";
      this.statusBar.show();
      return;
    }

    if (!this.book) {
      this.renderIdle();
      return;
    }

    const chapter = this.chapters[this.chapterIndex];
    const snippet = getSnippet(this.chapterText, this.offset, getSnippetLength());
    const progress =
      this.chapterText.length > 0 ? Math.min(100, Math.floor((this.offset / this.chapterText.length) * 100)) : 0;

    this.statusBar.text = snippet;
    this.statusBar.tooltip = [
      `${this.book.name} - ${this.book.author}`,
      chapter ? `${this.chapterIndex + 1}/${this.chapters.length} ${chapter.title}` : "",
      `本章 ${progress}%`,
      "点击下一页",
    ]
      .filter(Boolean)
      .join("\n");
    this.statusBar.command = "yuedu.nextSnippet";
    this.statusBar.show();
  }

  private stopAutoTurn(): void {
    if (this.autoTurnTimer) {
      clearInterval(this.autoTurnTimer);
      this.autoTurnTimer = undefined;
    }
  }

  private resumeReadingView(): void {
    this.paused = false;
    this.hidden = false;
    this.stealthText = undefined;
  }

  private getCurrentPage(): number {
    return Math.floor(this.offset / getSnippetLength()) + 1;
  }
}

function getConfig(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration("yuedu");
}

function getSnippetLength(): number {
  return getConfig().get<number>("snippetLength", 28);
}

function pickHelloWorld(): string {
  const index = Math.floor(Math.random() * HELLO_WORLD_LABELS.length);
  return `$(code) ${HELLO_WORLD_LABELS[index]}`;
}
