import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev 跨域：公网临时穿透域名必须列入，否则浏览器拿不到 RSC/JS，只剩蓝底空屏
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "192.168.31.240",
    "*.trycloudflare.com",
    "*.serveousercontent.com",
    "*.serveo.net",
    "*.lhr.life",
    "*.localhost.run",
    "*.ngrok-free.app",
    "*.ngrok.app",
    "*.loca.lt",
  ],
  // Hide the bottom-left Next.js route / issue indicator during mobile preview.
  devIndicators: false,
  // 手机/微信极易缓存旧 JS；开发期禁止缓存
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, must-revalidate" },
          { key: "Pragma", value: "no-cache" },
        ],
      },
    ];
  },
};

export default nextConfig;
