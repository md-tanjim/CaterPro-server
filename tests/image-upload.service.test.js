import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/config/env.js", () => ({
  env: { IMGBB_API_KEY: "unit-test-imgbb-key" },
}));

const { ImageUploadError, uploadProfileImage } = await import("../src/modules/users/image-upload.service.js");

const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ImgBB profile image upload service", () => {
  it("sends a validated image to ImgBB and returns the hosted HTTPS URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ data: { url: "https://i.ibb.co/example/avatar.png" } }),
      { status: 200, headers: { "content-type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    const url = await uploadProfileImage({
      buffer: validPng,
      mimetype: "image/png",
      originalname: "avatar.png",
    });

    expect(url).toBe("https://i.ibb.co/example/avatar.png");
    expect(fetchMock).toHaveBeenCalledOnce();

    const [requestUrl, options] = fetchMock.mock.calls[0];
    expect(requestUrl).toContain("https://api.imgbb.com/1/upload?key=unit-test-imgbb-key");
    expect(options.method).toBe("POST");
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.body.get("image")).toBeInstanceOf(Blob);
  });

  it("rejects invalid file signatures before contacting ImgBB", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(uploadProfileImage({
      buffer: Buffer.from("not an image"),
      mimetype: "image/png",
      originalname: "fake.png",
    })).rejects.toMatchObject({ name: "ImageUploadError", statusCode: 400 });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports ImgBB maintenance as a temporary service-unavailable error", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: { message: "Imgbb is currently down for maintenance." } }),
      { status: 400, headers: { "content-type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    await expect(uploadProfileImage({
      buffer: validPng,
      mimetype: "image/png",
      originalname: "avatar.png",
    })).rejects.toMatchObject({
      name: "ImageUploadError",
      statusCode: 503,
      message: "ImgBB is temporarily unavailable. Please try again later.",
    });
  });

  it("rejects hosted URLs outside the ImgBB image domain", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ data: { url: "https://example.com/avatar.png" } }),
      { status: 200, headers: { "content-type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    await expect(uploadProfileImage({
      buffer: validPng,
      mimetype: "image/png",
      originalname: "avatar.png",
    })).rejects.toBeInstanceOf(ImageUploadError);
  });
});
