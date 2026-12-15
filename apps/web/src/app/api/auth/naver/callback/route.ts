import { socialFinish } from "@/lib/social";
import { route } from "@/lib/http";
export const GET = route(async (req) => socialFinish("naver", req));
