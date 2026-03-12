import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      prompt,
      apiKey,
      aspectRatio = "1:1",
      is4K = false,
      images,
    } = body as {
      prompt: string;
      apiKey: string;
      aspectRatio: string;
      is4K: boolean;
      images?: Array<{ data: string; mimeType: string }>;
    };

    if (!apiKey) {
      return NextResponse.json(
        { error: "API key is required" },
        { status: 400 }
      );
    }

    if (!prompt) {
      return NextResponse.json(
        { error: "Prompt is required" },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    // Build contents — text part + optional image parts
    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [{ text: prompt }];

    if (images && images.length > 0) {
      for (const image of images) {
        parts.push({
          inlineData: {
            mimeType: image.mimeType,
            data: image.data,
          },
        });
      }
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-pro-image-preview",
      contents: [{ role: "user", parts }],
      config: {
        responseModalities: ["IMAGE", "TEXT"],
        imageConfig: {
          aspectRatio: aspectRatio,
          ...(is4K ? { imageSize: "4K" } : {}),
        },
      },
    });

    // Extract image from response
    const candidates = response.candidates;
    if (!candidates || candidates.length === 0) {
      return NextResponse.json(
        { error: "No response from model" },
        { status: 500 }
      );
    }

    const responseParts = candidates[0].content?.parts;
    if (!responseParts) {
      return NextResponse.json(
        { error: "No content in response" },
        { status: 500 }
      );
    }

    let imageData: string | null = null;
    let imageMimeType: string | null = null;
    let textResponse: string | null = null;

    for (const part of responseParts) {
      if (part.text) {
        textResponse = part.text;
      } else if (part.inlineData) {
        imageData = part.inlineData.data ?? null;
        imageMimeType = part.inlineData.mimeType ?? null;
      }
    }

    if (!imageData) {
      return NextResponse.json(
        {
          error:
            textResponse ||
            "No image was generated. Try a different prompt.",
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      image: imageData,
      mimeType: imageMimeType,
      text: textResponse,
    });
  } catch (error: unknown) {
    const raw =
      error instanceof Error ? error.message : String(error);
    console.error("Generation error:", raw);

    // Map raw errors to user-friendly messages
    const lower = raw.toLowerCase();
    let userMessage = "Something went wrong. Please try again.";
    let status = 500;

    if (
      lower.includes("api_key_invalid") ||
      lower.includes("invalid api key") ||
      lower.includes("api key not valid") ||
      lower.includes("401")
    ) {
      userMessage = "Invalid API key. Please check your key and try again.";
      status = 401;
    } else if (
      lower.includes("resource_exhausted") ||
      lower.includes("rate limit") ||
      lower.includes("quota") ||
      lower.includes("429")
    ) {
      userMessage = "Rate limited. Please wait a moment and try again.";
      status = 429;
    } else if (
      lower.includes("unavailable") ||
      lower.includes("503") ||
      lower.includes("service")
    ) {
      userMessage = "Service temporarily unavailable. Please try again later.";
      status = 503;
    } else if (
      lower.includes("safety") ||
      lower.includes("blocked") ||
      lower.includes("content filter") ||
      lower.includes("harm")
    ) {
      userMessage =
        "This prompt was filtered for safety. Try a different prompt.";
      status = 422;
    } else if (
      lower.includes("invalid_argument") ||
      lower.includes("invalid argument") ||
      lower.includes("400")
    ) {
      userMessage = "Invalid request. Please try a different prompt.";
      status = 400;
    }

    return NextResponse.json({ error: userMessage }, { status });
  }
}
