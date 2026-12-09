"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  validateCustomVerseInput,
  type CustomVerse,
  type CustomVerseInput,
} from "@/modules/storage/customVersesStore";

interface VerseFormModalProps {
  mode: "add" | "edit";
  initialReference?: string;
  initialText?: string;
  onClose: () => void;
  onSubmit: (input: CustomVerseInput) => void;
}

export function VerseFormModal({
  mode,
  initialReference = "",
  initialText = "",
  onClose,
  onSubmit,
}: VerseFormModalProps) {
  const [reference, setReference] = useState(initialReference);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState<{ field: "reference" | "text"; message: string } | null>(null);

  const referenceInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    referenceInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validated = validateCustomVerseInput({ reference, text });
    if (!validated.ok) {
      setError({ field: validated.field, message: validated.message });
      if (validated.field === "reference") {
        referenceInputRef.current?.focus();
      } else {
        textInputRef.current?.focus();
      }
      return;
    }
    setError(null);
    onSubmit({ reference: validated.reference, text: validated.text });
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-black/45 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-verse-modal-title"
        className="w-full max-w-md rounded-t-3xl bg-[#FAF8F4] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 shadow-2xl sm:rounded-3xl sm:pb-6 sm:pt-6"
      >
        <div className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-[#D6D0C4] sm:hidden" aria-hidden="true" />

        <div className="mb-4 flex items-center justify-between">
          <h2 id="custom-verse-modal-title" className="text-lg font-bold tracking-tight text-[#1C1917]">
            {mode === "add" ? "내 암송 구절 추가" : "내 암송 구절 수정"}
          </h2>
          <span className="rounded-full border border-[#E7DFD3] bg-[#F5EFE6] px-2.5 py-0.5 text-[11px] font-bold text-[#78350F]">
            내 구절
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="verse-reference-input" className="mb-1.5 block text-xs font-bold text-[#57534E]">
              장절
            </label>
            <input
              ref={referenceInputRef}
              id="verse-reference-input"
              type="text"
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                if (error?.field === "reference") setError(null);
              }}
              placeholder="예: 시편 23:1"
              className={`w-full rounded-2xl border bg-white px-4 py-3 text-base text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none ${
                error?.field === "reference"
                  ? "border-[#DC2626] focus:border-[#DC2626]"
                  : "border-[#E7E2D8] focus:border-[#1E4D3B]"
              }`}
            />
          </div>

          <div>
            <label htmlFor="verse-text-input" className="mb-1.5 block text-xs font-bold text-[#57534E]">
              본문
            </label>
            <textarea
              ref={textInputRef}
              id="verse-text-input"
              rows={4}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (error?.field === "text") setError(null);
              }}
              placeholder="암송할 성경 본문을 입력해 주세요."
              className={`w-full resize-none rounded-2xl border bg-white px-4 py-3 text-base leading-relaxed text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none ${
                error?.field === "text"
                  ? "border-[#DC2626] focus:border-[#DC2626]"
                  : "border-[#E7E2D8] focus:border-[#1E4D3B]"
              }`}
            />
            <p className="mt-1.5 text-[12px] text-[#57534E]">
              입력한 본문을 기준으로 음성인식 암송 채점이 진행됩니다.
            </p>
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-[#FEE2E2]/90 px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]">
              {error.message}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-[#F2EFE9] text-[15px] font-bold text-[#1C1917] active:scale-[0.98]"
            >
              취소
            </button>
            <button
              type="submit"
              className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-[#1E4D3B] text-[15px] font-bold text-white shadow-sm active:scale-[0.98]"
            >
              {mode === "add" ? "추가하기" : "저장하기"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteVerseConfirmModalProps {
  verse: CustomVerse;
  isCompleted: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteVerseConfirmModal({
  verse,
  isCompleted,
  onCancel,
  onConfirm,
}: DeleteVerseConfirmModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-black/45 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-verse-dialog-title"
        className="w-full max-w-md rounded-t-3xl bg-[#FAF8F4] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 shadow-2xl sm:rounded-3xl sm:pb-6 sm:pt-6"
      >
        <h2 id="delete-verse-dialog-title" className="text-lg font-bold tracking-tight text-[#1C1917]">
          내 구절을 삭제할까요?
        </h2>

        <div className="mt-3.5 rounded-2xl border border-[#E7E2D8] bg-white p-3.5">
          <p className="text-sm font-bold text-[#1C1917]">{verse.reference}</p>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#57534E]">{verse.text}</p>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#57534E]">
          {isCompleted
            ? "삭제하면 이 구절의 암송 완료 기록도 함께 정리됩니다."
            : "삭제한 구절은 목록에서 제거되며 복구할 수 없습니다."}
        </p>

        <div className="mt-5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-[#F2EFE9] text-[15px] font-bold text-[#1C1917] active:scale-[0.98]"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-[#DC2626] text-[15px] font-bold text-white shadow-sm active:scale-[0.98]"
          >
            삭제하기
          </button>
        </div>
      </div>
    </div>
  );
}
