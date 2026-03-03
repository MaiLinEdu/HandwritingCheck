import { NextRequest, NextResponse } from "next/server";
import Client, {
  RecognizeAllTextRequest,
} from "@alicloud/ocr-api20210707";
import { Config } from "@alicloud/openapi-client";
import { Readable } from "stream";

// 文件大小上限 10MB
const MAX_FILE_SIZE = 10 * 1024 * 1024;
// 支持的文件类型
const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/jpg",
  "application/pdf",
];
// PDF 最大页数限制（避免超长 PDF 导致的性能问题）
const MAX_PDF_PAGES = 20;

/**
 * 创建阿里云 OCR 客户端实例
 * 使用环境变量中的 AccessKey 进行身份认证
 * endpoint 指向阿里云 OCR 的华东2（上海）节点
 */
function createOcrClient(): Client {
  const config = new Config({
    accessKeyId: process.env.ALIYUN_ACCESS_KEY_ID,
    accessKeySecret: process.env.ALIYUN_ACCESS_KEY_SECRET,
  });
  // 阿里云 OCR API 的服务地址
  config.endpoint = "ocr-api.cn-hangzhou.aliyuncs.com";
  return new Client(config);
}

/**
 * 获取 PDF 文件的总页数
 * 使用 pdf-parse (v2) 的 PDFParse 类解析 PDF 元数据
 * 仅调用 getInfo() 获取页数，不做文本内容解析
 */
async function getPdfPageCount(buffer: Buffer): Promise<number> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const info = await parser.getInfo();
    return info.total;
  } finally {
    await parser.destroy();
  }
}

/**
 * 调用阿里云 OCR 的 RecognizeAllText 统一识别接口
 *
 * 参数说明:
 * - type: "Advanced" 表示使用高精度通用文字识别
 * - body: 文件的可读流（图片或 PDF）
 * - pageNo: PDF 的页码（从 1 开始），图片传 0 或不传
 *
 * 返回: 识别出的文本内容
 */
async function callOcrApi(
  client: Client,
  buffer: Buffer,
  pageNo?: number
): Promise<string> {
  const stream = Readable.from(buffer);

  const request = new RecognizeAllTextRequest({
    type: "Advanced",
    body: stream,
    ...(pageNo !== undefined && { pageNo }),
  });

  const response = await client.recognizeAllText(request);

  // 从响应中提取文本内容
  // response.body.data.content 包含该页（或该图片）识别出的完整文本
  const content = response.body?.data?.content;
  if (!content) {
    return "";
  }
  return content;
}

export async function POST(request: NextRequest) {
  try {
    // 1. 检查环境变量是否配置
    if (
      !process.env.ALIYUN_ACCESS_KEY_ID ||
      !process.env.ALIYUN_ACCESS_KEY_SECRET
    ) {
      return NextResponse.json(
        { error: "服务端未配置阿里云 AccessKey，请联系管理员" },
        { status: 500 }
      );
    }

    // 2. 解析上传的表单数据
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "请选择要上传的文件" },
        { status: 400 }
      );
    }

    // 3. 校验文件类型
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: "不支持的文件格式，请上传 JPG、PNG 或 PDF 文件" },
        { status: 400 }
      );
    }

    // 4. 校验文件大小
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "文件大小超过 10MB 限制" },
        { status: 400 }
      );
    }

    // 5. 将文件读入 Buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 6. 创建 OCR 客户端
    const client = createOcrClient();

    const isPdf = file.type === "application/pdf";

    if (!isPdf) {
      // ====== 图片处理逻辑 ======
      // 图片直接调用 OCR 接口，无需指定页码
      const text = await callOcrApi(client, buffer);
      return NextResponse.json({ text, pages: 1 });
    }

    // ====== PDF 处理逻辑 ======
    // 阿里云 RecognizeAllText 原生支持 PDF，通过 pageNo 参数指定页码
    // 策略：先获取 PDF 总页数，然后逐页调用 OCR 接口，最后拼接结果

    // 6a. 获取 PDF 总页数
    const totalPages = await getPdfPageCount(buffer);

    if (totalPages === 0) {
      return NextResponse.json(
        { error: "PDF 文件为空或无法解析" },
        { status: 400 }
      );
    }

    if (totalPages > MAX_PDF_PAGES) {
      return NextResponse.json(
        {
          error: `PDF 页数过多（${totalPages} 页），最多支持 ${MAX_PDF_PAGES} 页`,
        },
        { status: 400 }
      );
    }

    // 6b. 逐页调用 OCR 接口
    // 注意：为了控制并发和避免触发频率限制，采用串行调用
    const pageTexts: string[] = [];

    for (let page = 1; page <= totalPages; page++) {
      const text = await callOcrApi(client, buffer, page);
      pageTexts.push(text);
    }

    // 6c. 按页码拼接结果，使用分隔符区分不同页面
    const combinedText = pageTexts
      .map((text, index) => {
        const header = `———— 第 ${index + 1} 页 ————`;
        return `${header}\n${text.trim()}`;
      })
      .join("\n\n");

    return NextResponse.json({
      text: combinedText,
      pages: totalPages,
    });
  } catch (error: unknown) {
    console.error("OCR API error:", error);

    // 尝试提取更详细的错误信息
    let errorMessage = "文字识别失败，请稍后重试";

    if (error instanceof Error) {
      // 阿里云 SDK 常见错误处理
      const msg = error.message;
      if (msg.includes("InvalidAccessKeyId")) {
        errorMessage = "阿里云 AccessKey 无效，请检查配置";
      } else if (msg.includes("Throttling")) {
        errorMessage = "请求过于频繁，请稍后重试";
      } else if (msg.includes("InvalidImage") || msg.includes("InvalidFile")) {
        errorMessage = "文件内容无法识别，请确认文件是否损坏";
      } else if (msg.includes("ENOTFOUND") || msg.includes("ECONNREFUSED")) {
        errorMessage = "无法连接到阿里云服务，请检查网络";
      }
    }

    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
