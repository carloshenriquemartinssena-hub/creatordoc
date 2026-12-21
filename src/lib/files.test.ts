import { describe, expect, it } from "vitest";
import { fileNameOf, isPhoneFile } from "./files";

describe("file names", () => {
  it("reads computer paths and phone addresses", () => {
    expect(fileNameOf("C:\\Videos\\corte #1.mp4")).toBe("corte #1.mp4");
    expect(fileNameOf("/home/a/b.png")).toBe("b.png");
    expect(fileNameOf("content://com.android.providers.media.documents/document/video%3A12#Meu%20v%C3%ADdeo%20%231.mp4")).toBe("Meu vídeo #1.mp4");
    expect(fileNameOf("content://x/document/1")).toBe("Arquivo do celular");
    expect(fileNameOf("content://x/document/1#%E0%A4%A")).toBe("%E0%A4%A");
    expect(isPhoneFile("content://x/1#a.mp4")).toBe(true);
    expect(isPhoneFile("D:\\a.mp4")).toBe(false);
  });
});
