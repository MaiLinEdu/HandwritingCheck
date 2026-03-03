"use client";

import { useState, useRef, useCallback, type DragEvent, type ChangeEvent } from "react";
import {
  Upload,
  FileText,
  Image as ImageIcon,
  Loader2,
  Copy,
  Check,
  RotateCcw,
  ScanText,
} from "lucide-react";
import Toast, { type ToastType } from "./components/Toast";

// 支持的文件类型
const ACCEPTED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/jpg",
  "application/pdf",
];
const ACCEPTED_EXTENSIONS = ".jpg,.jpeg,.png,.pdf";
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pageCount, setPageCount] = useState<number | null>(null);

  // Toast 状态
  const [toast, setToast] = useState<{
    visible: boolean;
    message: string;
    type: ToastType;
  }>({ visible: false, message: "", type: "success" });

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((message: string, type: ToastType) => {
    setToast({ visible: true, message, type });
  }, []);

  const closeToast = useCallback(() => {
    setToast((prev) => ({ ...prev, visible: false }));
  }, []);

  /** 校验并设置选中的文件 */
  const handleFile = useCallback(
    (selectedFile: File) => {
      // 校验文件类型
      if (!ACCEPTED_TYPES.includes(selectedFile.type)) {
        showToast("不支持的文件格式，请上传 JPG、PNG 或 PDF 文件", "error");
        return;
      }
      // 校验文件大小
      if (selectedFile.size > MAX_FILE_SIZE) {
        showToast("文件大小超过 10MB 限制", "error");
        return;
      }

      setFile(selectedFile);
      setExtractedText("");
      setPageCount(null);

      // 生成预览
      if (selectedFile.type === "application/pdf") {
        // PDF 使用 object URL 以便 iframe/object 预览
        const url = URL.createObjectURL(selectedFile);
        setPreview(url);
      } else {
        // 图片使用 FileReader 生成 data URL
        const reader = new FileReader();
        reader.onload = (e) => setPreview(e.target?.result as string);
        reader.readAsDataURL(selectedFile);
      }
    },
    [showToast]
  );

  /** 拖拽事件处理 */
  const handleDragOver = useCallback((e: DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile) handleFile(droppedFile);
    },
    [handleFile]
  );

  /** 点击选择文件 */
  const handleInputChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const selectedFile = e.target.files?.[0];
      if (selectedFile) handleFile(selectedFile);
    },
    [handleFile]
  );

  /** 调用 OCR 接口提取文字 */
  const handleExtract = useCallback(async () => {
    if (!file) return;

    setIsLoading(true);
    setExtractedText("");
    setPageCount(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/ocr", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        showToast(data.error || "文字识别失败，请稍后重试", "error");
        return;
      }

      setExtractedText(data.text || "");
      setPageCount(data.pages || null);
      showToast("文字提取成功！", "success");
    } catch {
      showToast("网络请求失败，请检查网络连接", "error");
    } finally {
      setIsLoading(false);
    }
  }, [file, showToast]);

  /** 一键复制 */
  const handleCopy = useCallback(async () => {
    if (!extractedText) return;
    try {
      await navigator.clipboard.writeText(extractedText);
      setCopied(true);
      showToast("已复制到剪贴板", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("复制失败，请手动选择文本复制", "error");
    }
  }, [extractedText, showToast]);

  /** 清空重置 */
  const handleReset = useCallback(() => {
    // 释放 object URL 防止内存泄漏
    if (preview && file?.type === "application/pdf") {
      URL.revokeObjectURL(preview);
    }
    setFile(null);
    setPreview(null);
    setExtractedText("");
    setPageCount(null);
    setCopied(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [preview, file]);

  const isPdf = file?.type === "application/pdf";

  return (
    <main className="min-h-screen py-8 px-4">
      <div className="max-w-5xl mx-auto">
        {/* 页面标题 */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-3 mb-3">
            <ScanText className="w-8 h-8 text-blue-600" />
            <h1 className="text-3xl font-bold text-gray-900">
              OCR 文字提取工具
            </h1>
          </div>
          <p className="text-gray-500">
            支持 JPG、PNG 图片和 PDF 文件，快速提取文字内容
          </p>
        </div>

        {/* 拖拽上传区 */}
        {!file && (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`
              relative mx-auto max-w-2xl border-2 border-dashed rounded-2xl p-12
              cursor-pointer transition-all duration-200 ease-in-out
              ${
                isDragging
                  ? "border-blue-500 bg-blue-50 scale-[1.02]"
                  : "border-gray-300 bg-white hover:border-blue-400 hover:bg-gray-50"
              }
            `}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              onChange={handleInputChange}
              className="hidden"
            />
            <div className="flex flex-col items-center gap-4">
              <div
                className={`
                  w-16 h-16 rounded-full flex items-center justify-center transition-colors
                  ${isDragging ? "bg-blue-100" : "bg-gray-100"}
                `}
              >
                <Upload
                  className={`w-8 h-8 ${
                    isDragging ? "text-blue-600" : "text-gray-400"
                  }`}
                />
              </div>
              <div className="text-center">
                <p className="text-lg font-medium text-gray-700">
                  {isDragging ? "松开即可上传" : "拖拽文件到此处，或点击选择"}
                </p>
                <p className="mt-2 text-sm text-gray-400">
                  支持 JPG、PNG、PDF，最大 10MB
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 文件已选中：预览 + 操作 + 结果 */}
        {file && (
          <div className="space-y-6">
            {/* 文件信息栏 */}
            <div className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-5 py-3">
              <div className="flex items-center gap-3 min-w-0">
                {isPdf ? (
                  <FileText className="w-5 h-5 text-red-500 shrink-0" />
                ) : (
                  <ImageIcon className="w-5 h-5 text-blue-500 shrink-0" />
                )}
                <span className="text-sm font-medium text-gray-700 truncate">
                  {file.name}
                </span>
                <span className="text-xs text-gray-400 shrink-0">
                  ({(file.size / 1024).toFixed(1)} KB)
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleExtract}
                  disabled={isLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      正在提取...
                    </>
                  ) : (
                    <>
                      <ScanText className="w-4 h-4" />
                      开始提取
                    </>
                  )}
                </button>
                <button
                  onClick={handleReset}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  重置
                </button>
              </div>
            </div>

            {/* 预览 + 结果区域（响应式两栏布局） */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* 左侧：文件预览 */}
              <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
                  <h2 className="text-sm font-semibold text-gray-700">
                    文件预览
                  </h2>
                </div>
                <div className="p-4">
                  {isPdf ? (
                    <div className="flex flex-col items-center justify-center py-8 gap-4">
                      <FileText className="w-16 h-16 text-red-400" />
                      <p className="text-sm text-gray-600 font-medium">
                        {file.name}
                      </p>
                      {preview && (
                        <object
                          data={preview}
                          type="application/pdf"
                          className="w-full h-[400px] rounded-lg border border-gray-200"
                        >
                          <p className="text-sm text-gray-400 text-center py-4">
                            浏览器不支持 PDF 预览
                          </p>
                        </object>
                      )}
                    </div>
                  ) : (
                    preview && (
                      <div className="flex items-center justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={preview}
                          alt="预览"
                          className="max-w-full max-h-[500px] rounded-lg object-contain"
                        />
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* 右侧：提取结果 */}
              <div className="bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col">
                <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-gray-700">
                    提取结果
                    {pageCount !== null && pageCount > 1 && (
                      <span className="ml-2 text-xs font-normal text-gray-400">
                        （共 {pageCount} 页）
                      </span>
                    )}
                  </h2>
                  {extractedText && (
                    <button
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-md hover:bg-gray-50 transition-colors"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-green-500" />
                          已复制
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          复制文本
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col">
                  {isLoading ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 py-12">
                      <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
                      <p className="text-sm text-gray-500">
                        正在识别文字，请稍候...
                      </p>
                    </div>
                  ) : (
                    <textarea
                      value={extractedText}
                      onChange={(e) => setExtractedText(e.target.value)}
                      placeholder="提取的文字将显示在此处..."
                      className="flex-1 w-full min-h-[300px] p-3 text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder:text-gray-400"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Toast 通知 */}
      <Toast
        message={toast.message}
        type={toast.type}
        visible={toast.visible}
        onClose={closeToast}
      />

      {/* 全局自定义动画样式 */}
      <style jsx global>{`
        @keyframes slide-in {
          from {
            opacity: 0;
            transform: translateX(100%);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }
        .animate-slide-in {
          animation: slide-in 0.3s ease-out;
        }
      `}</style>
    </main>
  );
}
