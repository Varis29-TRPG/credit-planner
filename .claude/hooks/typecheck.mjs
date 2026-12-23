// Stop フック：型チェックが通るまで Claude に作業を終わらせない。
// 使い方: node typecheck.mjs <型チェックのコマンド>
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const command = process.argv.slice(2).join(" ");

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  // 手動で実行したときは入力なしでもよい
}

// プランモードではファイルを直せないので、止めない
if (input.permission_mode === "plan") process.exit(0);

function block(reason) {
  process.stderr.write(reason + "\n");
  process.exitCode = 2; // 2 = 終了を差し止め、理由を Claude に渡す
}

if (!command) {
  block("型チェックのコマンドが指定されていません。.claude/settings.json の Stop フックを確認してください。");
} else {
  const result = spawnSync(command, {
    shell: true,
    cwd: process.env.CLAUDE_PROJECT_DIR || process.cwd(),
    encoding: "utf8",
    timeout: 5 * 60 * 1000,
    maxBuffer: 50 * 1024 * 1024,
  });

  if (result.status !== 0) {
    const lines = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim().split(/\r?\n/);
    const shown = lines.slice(0, 60).join("\n");
    const rest = lines.length > 60 ? `\n…ほか ${lines.length - 60} 行` : "";
    const why = result.error ? `\n実行エラー: ${result.error.message}` : "";
    block(
      `型チェックが通っていません（${command}）。直してから終えてください。\n` +
        "any、@ts-ignore、type: ignore、チェック設定の緩和、このフックの変更で通さないこと。\n" +
        "ユーザーの判断が必要なら AskUserQuestion で聞くこと。" +
        `${why}\n\n${shown}${rest}`,
    );
  }
}
