import { serviceProviderConfig } from "@aude/core/scim";
import { scim, scimJson } from "@/lib/scim";

export const GET = scim(async () => scimJson(serviceProviderConfig()));
