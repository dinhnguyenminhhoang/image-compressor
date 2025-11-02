"use client";

import { useState } from "react";
import imageCompression from "browser-image-compression";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import {
  ArrowDownTrayIcon,
  TrashIcon,
  PhotoIcon,
  Cog6ToothIcon,
  InformationCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

interface ImageData {
  id: string;
  originalFile: File;
  compressedFile: File | null;
  originalPreview: string;
  compressedPreview: string;
  originalInfo: ImageInfo;
  compressedInfo: ImageInfo | null;
  status: "pending" | "compressing" | "completed" | "error";
  progress: number;
}

interface ImageInfo {
  size: number;
  width: number;
  height: number;
  format: string;
  name: string;
}

interface CompressionSettings {
  quality: number;
  maxSizeMB: number;
  maxWidth: number;
  maxHeight: number;
  outputFormat: "original" | "jpeg" | "png" | "webp";
}

export default function Home() {
  const [images, setImages] = useState<ImageData[]>([]);
  const [settings, setSettings] = useState<CompressionSettings>({
    quality: 80,
    maxSizeMB: 2,
    maxWidth: 1920,
    maxHeight: 1920,
    outputFormat: "original",
  });
  const [showSettings, setShowSettings] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [compressing, setCompressing] = useState(false);

  const getImageInfo = async (file: File): Promise<ImageInfo> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve({
          size: file.size,
          width: img.width,
          height: img.height,
          format: file.type.split("/")[1].toUpperCase(),
          name: file.name,
        });
      };
      img.src = URL.createObjectURL(file);
    });
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;

    const newImages: ImageData[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith("image/")) continue;

      const info = await getImageInfo(file);
      const id = `${Date.now()}-${i}`;

      newImages.push({
        id,
        originalFile: file,
        compressedFile: null,
        originalPreview: URL.createObjectURL(file),
        compressedPreview: "",
        originalInfo: info,
        compressedInfo: null,
        status: "pending",
        progress: 0,
      });
    }

    setImages((prev) => [...prev, ...newImages]);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  };

  const compressImage = async (imageData: ImageData): Promise<ImageData> => {
    try {
      setImages((prev) =>
        prev.map((img) =>
          img.id === imageData.id
            ? { ...img, status: "compressing" as const, progress: 0 }
            : img
        )
      );

      const options = {
        maxSizeMB: settings.maxSizeMB,
        maxWidthOrHeight: Math.max(settings.maxWidth, settings.maxHeight),
        useWebWorker: true,
        quality: settings.quality / 100,
        fileType:
          settings.outputFormat === "original"
            ? imageData.originalFile.type
            : `image/${settings.outputFormat}`,
        onProgress: (progress: number) => {
          setImages((prev) =>
            prev.map((img) =>
              img.id === imageData.id ? { ...img, progress } : img
            )
          );
        },
      };

      const compressed = await imageCompression(
        imageData.originalFile,
        options
      );
      const compressedInfo = await getImageInfo(compressed);
      const compressedPreview = URL.createObjectURL(compressed);

      return {
        ...imageData,
        compressedFile: compressed,
        compressedInfo,
        compressedPreview,
        status: "completed",
        progress: 100,
      };
    } catch (error) {
      console.error("Lỗi nén ảnh:", error);
      return {
        ...imageData,
        status: "error",
      };
    }
  };

  const compressAll = async () => {
    setCompressing(true);
    const pendingImages = images.filter((img) => img.status === "pending");

    for (const img of pendingImages) {
      const compressed = await compressImage(img);
      setImages((prev) =>
        prev.map((i) => (i.id === compressed.id ? compressed : i))
      );
    }

    setCompressing(false);
  };

  const downloadImage = (imageData: ImageData) => {
    if (!imageData.compressedFile) return;
    const url = URL.createObjectURL(imageData.compressedFile);
    const a = document.createElement("a");
    a.href = url;
    a.download = `compressed-${imageData.originalFile.name}`;
    a.click();
  };

  const downloadAll = async () => {
    const completedImages = images.filter((img) => img.compressedFile);
    if (completedImages.length === 0) return;

    const zip = new JSZip();

    for (const img of completedImages) {
      if (img.compressedFile) {
        zip.file(`compressed-${img.originalFile.name}`, img.compressedFile);
      }
    }

    const content = await zip.generateAsync({ type: "blob" });
    saveAs(content, `compressed-images-${Date.now()}.zip`);
  };

  const removeImage = (id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
  };

  const clearAll = () => {
    images.forEach((img) => {
      URL.revokeObjectURL(img.originalPreview);
      if (img.compressedPreview) URL.revokeObjectURL(img.compressedPreview);
    });
    setImages([]);
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + " KB";
    return (bytes / 1024 / 1024).toFixed(2) + " MB";
  };

  const getCompressionRate = (original: number, compressed: number) => {
    return (((original - compressed) / original) * 100).toFixed(1);
  };

  const totalOriginalSize = images.reduce(
    (sum, img) => sum + img.originalInfo.size,
    0
  );
  const totalCompressedSize = images.reduce(
    (sum, img) => sum + (img.compressedInfo?.size || 0),
    0
  );
  const completedCount = images.filter(
    (img) => img.status === "completed"
  ).length;

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img
                src="/logo.png"
                alt="Logo"
                className="w-10 h-10 object-contain"
              />
              <h1 className="text-3xl font-bold text-gray-800">
                Image Compressor Pro
              </h1>
            </div>
            <button
              onClick={() => setShowSettings(!showSettings)}
              className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
            >
              <Cog6ToothIcon className="w-5 h-5" />
              Cài đặt
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow">
        <div className="max-w-7xl mx-auto px-4 py-8">
          {/* Settings Panel */}
          {showSettings && (
            <div className="bg-white rounded-xl shadow-lg p-6 mb-8 border border-gray-200">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold text-gray-800">
                  Cài đặt nén ảnh
                </h2>
                <button onClick={() => setShowSettings(false)}>
                  <XMarkIcon className="w-6 h-6 text-gray-500 hover:text-gray-700" />
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <div>
                  <label className="block mb-2 font-semibold text-gray-700">
                    Chất lượng: {settings.quality}%
                  </label>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={settings.quality}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        quality: Number(e.target.value),
                      })
                    }
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block mb-2 font-semibold text-gray-700">
                    Kích thước tối đa: {settings.maxSizeMB} MB
                  </label>
                  <input
                    type="range"
                    min="0.5"
                    max="10"
                    step="0.5"
                    value={settings.maxSizeMB}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        maxSizeMB: Number(e.target.value),
                      })
                    }
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block mb-2 font-semibold text-gray-700">
                    Chiều rộng tối đa (px)
                  </label>
                  <input
                    type="number"
                    value={settings.maxWidth}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        maxWidth: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block mb-2 font-semibold text-gray-700">
                    Chiều cao tối đa (px)
                  </label>
                  <input
                    type="number"
                    value={settings.maxHeight}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        maxHeight: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block mb-2 font-semibold text-gray-700">
                    Định dạng đầu ra
                  </label>
                  <select
                    value={settings.outputFormat}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        outputFormat: e.target.value as any,
                      })
                    }
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="original">Giữ nguyên</option>
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Upload Area */}
          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            className={`bg-white rounded-xl shadow-lg p-8 mb-8 border-2 border-dashed transition-all ${
              dragActive
                ? "border-blue-500 bg-blue-50"
                : "border-gray-300 hover:border-blue-400"
            }`}
          >
            <div className="text-center">
              <PhotoIcon className="w-16 h-16 mx-auto text-gray-400 mb-4" />
              <h3 className="text-xl font-semibold text-gray-700 mb-2">
                Kéo thả ảnh vào đây hoặc click để chọn
              </h3>
              <p className="text-gray-500 mb-4">
                Hỗ trợ: JPG, PNG, GIF, WebP - Có thể chọn nhiều ảnh cùng lúc
              </p>
              <label className="inline-block px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 cursor-pointer transition">
                Chọn ảnh
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => handleFiles(e.target.files)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Statistics */}
          {images.length > 0 && (
            <div className="bg-white rounded-xl shadow-lg p-6 mb-8 border border-gray-200">
              <div className="grid md:grid-cols-4 gap-6">
                <div className="text-center">
                  <p className="text-gray-600 mb-1">Tổng số ảnh</p>
                  <p className="text-3xl font-bold text-blue-600">
                    {images.length}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-gray-600 mb-1">Đã nén</p>
                  <p className="text-3xl font-bold text-green-600">
                    {completedCount}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-gray-600 mb-1">Kích thước gốc</p>
                  <p className="text-2xl font-bold text-gray-700">
                    {formatFileSize(totalOriginalSize)}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-gray-600 mb-1">Sau nén</p>
                  <p className="text-2xl font-bold text-green-600">
                    {formatFileSize(totalCompressedSize)}
                  </p>
                  {totalCompressedSize > 0 && (
                    <p className="text-sm text-green-600 mt-1">
                      ↓{" "}
                      {getCompressionRate(
                        totalOriginalSize,
                        totalCompressedSize
                      )}
                      %
                    </p>
                  )}
                </div>
              </div>

              <div className="flex gap-4 mt-6">
                <button
                  onClick={compressAll}
                  disabled={
                    compressing ||
                    images.every((img) => img.status !== "pending")
                  }
                  className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 disabled:bg-gray-400 transition"
                >
                  {compressing ? "Đang nén..." : "Nén tất cả"}
                </button>
                <button
                  onClick={downloadAll}
                  disabled={completedCount === 0}
                  className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-green-600 text-white rounded-lg font-semibold hover:bg-green-700 disabled:bg-gray-400 transition"
                >
                  <ArrowDownTrayIcon className="w-5 h-5" />
                  Tải tất cả (.zip)
                </button>
                <button
                  onClick={clearAll}
                  className="flex items-center gap-2 px-6 py-3 bg-red-600 text-white rounded-lg font-semibold hover:bg-red-700 transition"
                >
                  <TrashIcon className="w-5 h-5" />
                  Xóa tất cả
                </button>
              </div>
            </div>
          )}

          {/* Images Grid */}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {images.map((img) => (
              <div
                key={img.id}
                className="bg-white rounded-xl shadow-lg overflow-hidden border border-gray-200 hover:shadow-xl transition"
              >
                {/* Image Preview */}
                <div className="relative aspect-video bg-gray-100">
                  <img
                    src={img.compressedPreview || img.originalPreview}
                    alt={img.originalInfo.name}
                    className="w-full h-full object-cover"
                  />
                  <button
                    onClick={() => removeImage(img.id)}
                    className="absolute top-2 right-2 p-2 bg-red-500 text-white rounded-full hover:bg-red-600 transition"
                  >
                    <XMarkIcon className="w-4 h-4" />
                  </button>

                  {/* Status Badge */}
                  <div className="absolute top-2 left-2">
                    {img.status === "compressing" && (
                      <div className="px-3 py-1 bg-blue-500 text-white text-sm rounded-full">
                        Đang nén... {img.progress}%
                      </div>
                    )}
                    {img.status === "completed" && (
                      <div className="px-3 py-1 bg-green-500 text-white text-sm rounded-full">
                        ✓ Hoàn thành
                      </div>
                    )}
                    {img.status === "error" && (
                      <div className="px-3 py-1 bg-red-500 text-white text-sm rounded-full">
                        ✗ Lỗi
                      </div>
                    )}
                  </div>
                </div>

                {/* Image Info */}
                <div className="p-4">
                  <h3 className="font-semibold text-gray-800 mb-2 truncate">
                    {img.originalInfo.name}
                  </h3>

                  <div className="space-y-2 text-sm">
                    {/* Original Info */}
                    <div className="flex justify-between items-center p-2 bg-gray-50 rounded">
                      <span className="text-gray-600">Gốc:</span>
                      <span className="font-semibold">
                        {formatFileSize(img.originalInfo.size)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center p-2 bg-gray-50 rounded">
                      <span className="text-gray-600">Kích thước:</span>
                      <span className="font-semibold">
                        {img.originalInfo.width} × {img.originalInfo.height}
                      </span>
                    </div>
                    <div className="flex justify-between items-center p-2 bg-gray-50 rounded">
                      <span className="text-gray-600">Định dạng:</span>
                      <span className="font-semibold">
                        {img.originalInfo.format}
                      </span>
                    </div>

                    {/* Compressed Info */}
                    {img.compressedInfo && (
                      <>
                        <div className="flex justify-between items-center p-2 bg-green-50 rounded">
                          <span className="text-gray-600">Sau nén:</span>
                          <span className="font-semibold text-green-600">
                            {formatFileSize(img.compressedInfo.size)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center p-2 bg-green-50 rounded">
                          <span className="text-gray-600">Giảm:</span>
                          <span className="font-semibold text-green-600">
                            {getCompressionRate(
                              img.originalInfo.size,
                              img.compressedInfo.size
                            )}
                            %
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="mt-4 flex gap-2">
                    {img.status === "pending" && (
                      <button
                        onClick={() =>
                          compressImage(img).then((compressed) => {
                            setImages((prev) =>
                              prev.map((i) =>
                                i.id === compressed.id ? compressed : i
                              )
                            );
                          })
                        }
                        className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition text-sm font-semibold"
                      >
                        Nén ngay
                      </button>
                    )}
                    {img.status === "completed" && (
                      <button
                        onClick={() => downloadImage(img)}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition text-sm font-semibold"
                      >
                        <ArrowDownTrayIcon className="w-4 h-4" />
                        Tải về
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                {img.status === "compressing" && (
                  <div className="h-1 bg-gray-200">
                    <div
                      className="h-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${img.progress}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Empty State */}
          {images.length === 0 && (
            <div className="text-center py-16 text-gray-500">
              <InformationCircleIcon className="w-16 h-16 mx-auto mb-4 text-gray-400" />
              <p className="text-lg">Chưa có ảnh nào được chọn</p>
              <p className="text-sm mt-2">Hãy tải lên ảnh để bắt đầu nén</p>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-gray-200 mt-auto">
        <div className="max-w-7xl mx-auto px-4 py-6 text-center text-gray-600 text-sm">
          <p>
            Image Compressor Pro - Nén ảnh nhanh chóng, chất lượng cao 🚀
            -DONATE : 050133514497 - SACOMBANK - DINH NGUYEN MINH HOANG
          </p>
        </div>
      </footer>
    </div>
  );
}
