import { socialStart } from "@/lib/social";
import { route } from "@/lib/http";
export const GET = route(async (req) => socialStart("naver", req));
