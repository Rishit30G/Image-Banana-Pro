"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  SentIcon,
  Attachment01Icon,
  Download01Icon,
  Image01Icon,
  Key01Icon,
  AspectRatioIcon,
  Cancel01Icon,
  AiImageIcon,
  LinkSquare01Icon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectGroup,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

// ─── API Key Obfuscation ─────────────────────────────────────────────────────

const OBFUSCATION_SALT = "ImageBananaPro2026";

function obfuscate(value: string): string {
  const encoded = new TextEncoder().encode(value);
  const salt = new TextEncoder().encode(OBFUSCATION_SALT);
  const result = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    result[i] = encoded[i] ^ salt[i % salt.length];
  }
  return btoa(String.fromCharCode(...result));
}

function deobfuscate(stored: string): string {
  try {
    const decoded = Uint8Array.from(atob(stored), (c) => c.charCodeAt(0));
    const salt = new TextEncoder().encode(OBFUSCATION_SALT);
    const result = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      result[i] = decoded[i] ^ salt[i % salt.length];
    }
    return new TextDecoder().decode(result);
  } catch {
    return stored; // fallback for legacy plaintext keys
  }
}

function maskKey(key: string): string {
  if (key.length <= 8) return "••••••••";
  return key.slice(0, 4) + "••••" + key.slice(-4);
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface AttachedImage {
  dataUrl: string;
  mimeType: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  prompt?: string;
  attachedImages?: AttachedImage[];
  generatedImage?: string;
  generatedImageMimeType?: string;
  text?: string;
  aspectRatio?: string;
  is4K?: boolean;
  isLoading?: boolean;
}

// ─── Aspect ratio to CSS ratio mapping ───────────────────────────────────────

const ASPECT_CSS: Record<string, string> = {
  "1:1": "1/1",
  "16:9": "16/9",
  "4:3": "4/3",
  "3:4": "3/4",
};

// ─── Component ───────────────────────────────────────────────────────────────

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [is4K, setIs4K] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Load API key from localStorage
  useEffect(() => {
    const stored = localStorage.getItem("image-banana-api-key");
    if (stored) {
      const key = deobfuscate(stored);
      setApiKey(key);
    }
  }, []);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      const el = scrollRef.current.querySelector(
        "[data-radix-scroll-area-viewport]"
      );
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [messages]);

  const saveApiKey = useCallback(() => {
    setApiKey(apiKeyInput);
    localStorage.setItem("image-banana-api-key", obfuscate(apiKeyInput));
    setApiKeyDialogOpen(false);
    toast.success("API key saved");
  }, [apiKeyInput]);

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;

      Array.from(files).forEach((file) => {
        if (!file.type.startsWith("image/")) {
          toast.error(`"${file.name}" is not an image file`);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          setAttachedImages((prev) => [
            ...prev,
            { dataUrl: result, mimeType: file.type },
          ]);
        };
        reader.readAsDataURL(file);
      });

      // Reset so selecting the same files again triggers onChange
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    []
  );

  const removeAttachment = useCallback((index: number) => {
    setAttachedImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const removeAllAttachments = useCallback(() => {
    setAttachedImages([]);
  }, []);

  const handleSend = useCallback(async () => {
    if (!prompt.trim() && attachedImages.length === 0) return;
    if (!apiKey) {
      setApiKeyDialogOpen(true);
      toast.error("Please set your Gemini API key first");
      return;
    }

    const currentImages = [...attachedImages];

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      prompt: prompt.trim(),
      attachedImages: currentImages.length > 0 ? currentImages : undefined,
      aspectRatio,
      is4K,
    };

    const placeholderId = crypto.randomUUID();
    const placeholderMessage: Message = {
      id: placeholderId,
      role: "assistant",
      isLoading: true,
      aspectRatio,
    };

    setMessages((prev) => [...prev, userMessage, placeholderMessage]);
    setPrompt("");
    removeAllAttachments();
    setIsGenerating(true);

    try {
      const body: Record<string, unknown> = {
        prompt: prompt.trim(),
        apiKey,
        aspectRatio,
        is4K,
      };

      if (currentImages.length > 0) {
        body.images = currentImages.map((img) => ({
          data: img.dataUrl.split(",")[1],
          mimeType: img.mimeType,
        }));
      }

      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Generation failed");
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === placeholderId
            ? {
                ...m,
                isLoading: false,
                generatedImage: data.image,
                generatedImageMimeType: data.mimeType,
                text: data.text,
              }
            : m
        )
      );
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : "Something went wrong";
      toast.error(errorMsg);
      setMessages((prev) => prev.filter((m) => m.id !== placeholderId));
    } finally {
      setIsGenerating(false);
    }
  }, [
    prompt,
    apiKey,
    aspectRatio,
    is4K,
    attachedImages,
    removeAllAttachments,
  ]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  const handleDownload = useCallback(
    (base64: string, mimeType: string) => {
      const ext = mimeType.split("/")[1] || "png";
      const byteString = atob(base64);
      const ab = new ArrayBuffer(byteString.length);
      const ia = new Uint8Array(ab);
      for (let i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i);
      }
      const blob = new Blob([ab], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `image-banana-${Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
    []
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* ─── Header ───────────────────────────────────────────────────── */}
      <header className="flex shrink-0 items-center justify-between border-b px-6 py-4">
        <div className="flex items-center gap-3">
          <HugeiconsIcon icon={AiImageIcon} className="size-10" />
          <h1 className="font-pixel text-3xl max-lg:text-xl tracking-tight">
            Image Banana Pro 🍌
          </h1>
        </div>
        <Dialog open={apiKeyDialogOpen} onOpenChange={setApiKeyDialogOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2">
              <HugeiconsIcon icon={Key01Icon} data-icon="inline-start" />
              {apiKey ? "Key Set" : "Set API Key"}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Gemini API Key</DialogTitle>
              <DialogDescription>
                Enter your Google Gemini API key. It is stored locally in your
                browser and never sent to our servers.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4 pt-2">
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={apiKey ? maskKey(apiKey) : "AIza..."}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm tracking-tight outline-none focus:ring-1 focus:ring-ring"
              />
              <Button onClick={saveApiKey} disabled={!apiKeyInput.trim()}>
                Save Key
              </Button>
              <a
                href="https://support.google.com/googleapi/answer/6158862?hl=en"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <HugeiconsIcon icon={LinkSquare01Icon} className="size-3.5" />
                Ref: How to generate API keys
              </a>
            </div>
          </DialogContent>
        </Dialog>
      </header>

      {/* ─── Messages ─────────────────────────────────────────────────── */}
      <ScrollArea ref={scrollRef} className="min-h-0 flex-1">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8">
          {messages.length === 0 && (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 py-32 text-center">
              <HugeiconsIcon
                icon={AiImageIcon}
                className="size-10 text-muted-foreground/40"
              />
              <div className="space-y-4">
                <p className="font-pixel text-4xl text-muted-foreground/60">
                  Generate an image
                </p>
                <p className="mt-1 text-xl text-muted-foreground/40">
                  Type a prompt below or attach a reference image to get started
                </p>
              </div>
            </div>
          )}

          <AnimatePresence mode="popLayout">
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {msg.role === "user" ? (
                  /* ─── User bubble ─── */
                  <div className="flex flex-col items-end gap-2">
                    <div className="max-w-md rounded-2xl rounded-br-sm bg-primary px-4 py-3 text-primary-foreground">
                      {msg.attachedImages && msg.attachedImages.length > 0 && (
                        <div className={`mb-2 flex gap-1.5 ${msg.attachedImages.length > 1 ? 'flex-wrap' : ''}`}>
                          {msg.attachedImages.map((img, i) => (
                            <img
                              key={i}
                              src={img.dataUrl}
                              alt={`Attached ${i + 1}`}
                              className="max-h-32 rounded-lg object-cover"
                            />
                          ))}
                        </div>
                      )}
                      <p className="text-sm leading-relaxed">{msg.prompt}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {msg.aspectRatio && (
                        <Badge variant="secondary" className="text-xs">
                          {msg.aspectRatio}
                        </Badge>
                      )}
                      {msg.is4K && (
                        <Badge variant="secondary" className="text-xs">
                          4K
                        </Badge>
                      )}
                    </div>
                  </div>
                ) : (
                  /* ─── Assistant bubble ─── */
                  <div className="flex flex-col items-start gap-2">
                    {msg.isLoading ? (
                      <Skeleton
                        className="w-full max-w-md rounded-2xl"
                        style={{
                          aspectRatio:
                            ASPECT_CSS[msg.aspectRatio || "1:1"] || "1/1",
                        }}
                      />
                    ) : msg.generatedImage ? (
                      <div className="group relative w-full max-w-md">
                        <img
                          src={`data:${msg.generatedImageMimeType};base64,${msg.generatedImage}`}
                          alt="Generated"
                          className="w-full rounded-2xl border"
                          style={{
                            aspectRatio:
                              ASPECT_CSS[msg.aspectRatio || "1:1"] || "1/1",
                            objectFit: "cover",
                          }}
                        />
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="secondary"
                              size="icon"
                              className="absolute right-3 bottom-3 bg-background/80 backdrop-blur-sm shadow-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownload(
                                  msg.generatedImage!,
                                  msg.generatedImageMimeType || "image/png"
                                );
                              }}
                            >
                              <HugeiconsIcon
                                icon={Download01Icon}
                                data-icon="inline-start"
                              />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Download image</TooltipContent>
                        </Tooltip>
                        {msg.text && (
                          <p className="mt-2 text-xs text-muted-foreground">
                            {msg.text}
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </ScrollArea>

      {/* ─── Input area ───────────────────────────────────────────────── */}
      <div className="shrink-0 bg-background">
        <div className="mx-auto w-full max-w-2xl px-4 py-4">
          {/* Attachment preview */}
          {attachedImages.length > 0 && (
            <div className="mb-3 flex items-center gap-2 flex-wrap">
              {attachedImages.map((img, index) => (
                <div key={index} className="relative">
                  <img
                    src={img.dataUrl}
                    alt={`Attachment ${index + 1}`}
                    className="h-16 w-16 rounded-lg border object-cover"
                  />
                  <button
                    onClick={() => removeAttachment(index)}
                    className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
                  >
                    <HugeiconsIcon icon={Cancel01Icon} className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Main input row */}
          <div className="flex flex-col gap-3 rounded-2xl border bg-background p-3">
            <Textarea
              ref={textareaRef}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Describe the image you want to generate..."
              className="min-h-[56px] resize-none border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0"
              rows={2}
            />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {/* Attach image */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFileSelect}
                  className="hidden"
                  id="file-upload"
                />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <HugeiconsIcon
                        icon={Attachment01Icon}
                        data-icon="inline-start"
                      />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Attach image</TooltipContent>
                </Tooltip>


                {/* Aspect ratio */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex items-center">
                      <Select
                        value={aspectRatio}
                        onValueChange={setAspectRatio}
                      >
                        <SelectTrigger className="h-8 w-auto gap-1.5 border-0 bg-transparent px-2 text-xs shadow-none">
                          <HugeiconsIcon
                            icon={AspectRatioIcon}
                            className="size-4"
                          />
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="1:1">1:1</SelectItem>
                            <SelectItem value="16:9">16:9</SelectItem>
                            <SelectItem value="4:3">4:3</SelectItem>
                            <SelectItem value="3:4">3:4</SelectItem>
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>Aspect ratio</TooltipContent>
                </Tooltip>

                {/* 4K toggle */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <label className="flex cursor-pointer items-center gap-1.5 px-1 text-xs text-muted-foreground">
                      <Switch
                        checked={is4K}
                        onCheckedChange={setIs4K}
                        className="scale-75"
                      />
                      4K
                    </label>
                  </TooltipTrigger>
                  <TooltipContent>Generate in 4K resolution</TooltipContent>
                </Tooltip>
              </div>

              {/* Send button */}
              <Button
                size="icon"
                className="size-8 rounded-lg"
                onClick={handleSend}
                disabled={
                  isGenerating || (!prompt.trim() && attachedImages.length === 0)
                }
              >
                <HugeiconsIcon
                  icon={SentIcon}
                  data-icon="inline-start"
                />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
