"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { confirmInventoryIntake } from "@/app/inventory-actions";
import { StampButton } from "@/components/stamp-button";
import { MAX_INVENTORY_NAME, MAX_INVENTORY_NOTE } from "@/lib/inventory";
import {
  MAX_REVIEW_ROWS,
  MAX_SCAN_BYTES,
  voiceIntakeRows,
  type IntakeNames,
  type IntakeRow,
  type ScanMode,
} from "@/lib/inventory-intake";
import { fieldClass, labelClass } from "./inventory-forms";

type SpeechRecognition = {
  lang: string;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognition;
  webkitSpeechRecognition?: new () => SpeechRecognition;
};
type ReviewRow = IntakeRow & { id: number };

function speechConstructor() {
  const browser = window as SpeechWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const subscribeSpeechSupport = () => () => {};

export function InventoryIntake({
  scanConfigured,
  aliases,
  canonicalNames,
}: IntakeNames & {
  scanConfigured: boolean;
}) {
  const voiceSupported = useSyncExternalStore(
    subscribeSpeechSupport,
    () => Boolean(speechConstructor()),
    () => false,
  );
  const input = useRef<HTMLInputElement>(null);
  const mode = useRef<ScanMode>("receipt");
  const recognition = useRef<SpeechRecognition | null>(null);
  const nextId = useRef(0);
  const [lastMode, setLastMode] = useState<ScanMode | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [busy, setBusy] = useState<"scan" | "voice" | "save" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(
    () => () => {
      const active = recognition.current;
      if (active) {
        active.onresult = active.onerror = active.onend = null;
        active.abort();
      }
    },
    [],
  );

  function append(items: IntakeRow[]) {
    const remaining = MAX_REVIEW_ROWS - rows.length;
    const additions = items
      .slice(0, remaining)
      .map((row) => ({ ...row, id: nextId.current++ }));
    setRows((previous) => [...previous, ...additions]);
    if (items.length > remaining)
      setError("校对列表最多 100 项，超出的食材未加入。");
  }

  function chooseImage(nextMode: ScanMode) {
    mode.current = nextMode;
    input.current?.click();
  }

  async function scan(event: ChangeEvent<HTMLInputElement>) {
    const image = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!image) return;
    setError("");
    setNotice("");
    if (image.size > MAX_SCAN_BYTES) {
      setError("图片不能超过 8 MB。");
      return;
    }
    const scanMode = mode.current;
    const body = new FormData();
    body.set("mode", scanMode);
    body.set("image", image);
    setBusy("scan");
    try {
      const response = await fetch("/api/inventory/scan", {
        method: "POST",
        body,
      });
      if (response.status === 413) {
        setError("图片太大，请缩小后重试。");
        return;
      }
      if (response.status === 401) {
        setError("登录已失效，请重新登录。");
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      append(result.rows);
      setLastMode(scanMode);
    } catch {
      setError("图片识别失败，请重试或手录。");
    } finally {
      setBusy(null);
    }
  }

  function listen() {
    const Recognition = speechConstructor();
    if (!Recognition) return;
    setError("");
    setNotice("");
    setBusy("voice");
    try {
      const active = new Recognition();
      recognition.current = active;
      active.lang = "zh-CN";
      active.onresult = ({ results }) => {
        const transcript = Array.from(
          results,
          (result) => result[0]?.transcript ?? "",
        ).join(" ");
        const additions = voiceIntakeRows(transcript, {
          aliases,
          canonicalNames,
        });
        if (additions.length) append(additions);
        else setError("没有听到食材名称，请再说一次或手录。");
      };
      active.onerror = () => setError("语音识别失败，请检查麦克风权限或手录。");
      active.onend = () => {
        recognition.current = null;
        setBusy(null);
      };
      active.start();
    } catch {
      recognition.current = null;
      setBusy(null);
      setError("无法启动语音识别，请改用拍照或手录。");
    }
  }

  function update(id: number, changes: Partial<IntakeRow>) {
    setRows((previous) =>
      previous.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    );
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("save");
    setError("");
    setNotice("");
    try {
      const result = await confirmInventoryIntake(
        rows.map(({ rawText, canonicalName, status, boughtAt, note }) => ({
          rawText,
          canonicalName,
          status,
          boughtAt,
          note,
        })),
      );
      if (result.ok) {
        setRows([]);
        setNotice("已确认入库。");
      } else setError(result.error);
    } catch {
      setError("库存没能更新，请再试一次。");
    } finally {
      setBusy(null);
    }
  }

  const full = rows.length >= MAX_REVIEW_ROWS;
  return (
    <section
      aria-label="快速入库"
      className="frame-panel frame-panel-a min-w-0 max-w-5xl space-y-3 bg-paper p-4"
    >
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={scan}
        />
        <StampButton
          type="button"
          disabled={!scanConfigured || !!busy || full}
          onClick={() => chooseImage("receipt")}
        >
          扫小票{!scanConfigured && " · 未配置"}
        </StampButton>
        <StampButton
          type="button"
          disabled={!scanConfigured || !!busy || full}
          onClick={() => chooseImage("ingredients")}
        >
          拍食材{!scanConfigured && " · 未配置"}
        </StampButton>
        <StampButton
          type="button"
          disabled={!voiceSupported || !!busy || full}
          onClick={listen}
        >
          语音输入
        </StampButton>
      </div>
      <p className="text-sm text-sumi-soft">
        本应用不保存图片；适用 Google Gemini 免费版条款，内容可能用于改进 Google
        产品。可用语音或手录免上传图片。
      </p>
      {!voiceSupported && (
        <p className="text-sm text-sumi-soft">
          浏览器不支持语音输入，请改用拍照或手录。
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-shu">
          {error}
        </p>
      )}
      <p role="status" className="empty:hidden text-sm text-sumi-soft">
        {busy === "scan"
          ? "正在识别图片…"
          : busy === "voice"
            ? "正在听，请说出食材名称…"
            : busy === "save"
              ? "正在入库…"
              : notice}
      </p>
      {rows.length > 0 && (
        <form
          aria-label="入库校对"
          onSubmit={confirm}
          className="space-y-3 border-t border-rule pt-3"
        >
          <h3 className="section-title font-brush text-sumi">入库校对</h3>
          <fieldset disabled={!!busy} className="min-w-0 space-y-3">
            {rows.map((row) => (
              <div
                key={row.id}
                data-intake-row
                className="grid min-w-0 gap-2 border-b border-rule pb-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                <label className={labelClass}>
                  原始品名
                  <input
                    className={fieldClass}
                    maxLength={MAX_INVENTORY_NAME}
                    required
                    value={row.rawText}
                    onChange={(event) =>
                      update(row.id, { rawText: event.target.value })
                    }
                  />
                </label>
                <label className={labelClass}>
                  食材名称
                  <input
                    className={fieldClass}
                    maxLength={MAX_INVENTORY_NAME}
                    required
                    placeholder="待确认"
                    value={row.canonicalName}
                    onChange={(event) =>
                      update(row.id, { canonicalName: event.target.value })
                    }
                  />
                </label>
                <label className={labelClass}>
                  库存状态
                  <select
                    className={fieldClass}
                    value={row.status}
                    onChange={(event) =>
                      update(row.id, {
                        status:
                          event.target.value === "low" ? "low" : "in_stock",
                      })
                    }
                  >
                    <option value="in_stock">有</option>
                    <option value="low">快没了</option>
                  </select>
                </label>
                <label className={labelClass}>
                  购买日期
                  <input
                    className={fieldClass}
                    type="date"
                    value={row.boughtAt}
                    onChange={(event) =>
                      update(row.id, { boughtAt: event.target.value })
                    }
                  />
                </label>
                <label className={labelClass}>
                  备注
                  <input
                    className={fieldClass}
                    maxLength={MAX_INVENTORY_NOTE}
                    value={row.note}
                    onChange={(event) =>
                      update(row.id, { note: event.target.value })
                    }
                  />
                </label>
                <StampButton
                  className="self-end justify-self-start"
                  type="button"
                  tone="outline"
                  onClick={() =>
                    setRows((previous) =>
                      previous.filter(({ id }) => id !== row.id),
                    )
                  }
                >
                  移除
                </StampButton>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <StampButton type="submit">确认入库</StampButton>
              {lastMode && (
                <StampButton
                  type="button"
                  tone="outline"
                  disabled={!scanConfigured || full}
                  onClick={() => chooseImage(lastMode)}
                >
                  再扫一张
                </StampButton>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
