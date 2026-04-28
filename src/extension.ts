import * as vscode from "vscode";
import { ReaderController } from "./readerController";

let controller: ReaderController | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  controller = new ReaderController(context);
  context.subscriptions.push(controller);

  registerCommand(context, "yuedu.connect", () => controller?.connect());
  registerCommand(context, "yuedu.pickBook", () => controller?.pickBook());
  registerCommand(context, "yuedu.nextSnippet", () => controller?.nextSnippet());
  registerCommand(context, "yuedu.previousSnippet", () => controller?.previousSnippet());
  registerCommand(context, "yuedu.nextChapter", () => controller?.nextChapter());
  registerCommand(context, "yuedu.previousChapter", () => controller?.previousChapter());
  registerCommand(context, "yuedu.toggleAutoTurn", () => controller?.toggleAutoTurn());
  registerCommand(context, "yuedu.pause", () => controller?.pause());
  registerCommand(context, "yuedu.resume", () => controller?.resume());
  registerCommand(context, "yuedu.hide", () => controller?.hide());
  registerCommand(context, "yuedu.showCurrent", () => controller?.showCurrent());
  registerCommand(context, "yuedu.bossKey", () => controller?.bossKey());
  registerCommand(context, "yuedu.jumpToPage", () => controller?.jumpToPage());
  registerCommand(context, "yuedu.setJumpPage", () => controller?.setJumpPage());

  await controller.restore();
}

export function deactivate(): void {
  controller?.dispose();
  controller = undefined;
}

function registerCommand(
  context: vscode.ExtensionContext,
  command: string,
  callback: () => void | Thenable<void>
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(command, async () => {
      try {
        await callback();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        vscode.window.showErrorMessage(`yuedu: ${message}`);
      }
    })
  );
}
