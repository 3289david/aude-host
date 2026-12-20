import { ScimError } from "@aude/core/scim";
import { scim, scimJson } from "@/lib/scim";

// 그룹은 SSO 의 그룹 → 역할 매핑으로 다룬다. 비어 있는 목록을 돌려줘야 Okta · Entra 가 멈추지 않는다
export const GET = scim(async () => scimJson({ schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"], totalResults: 0, startIndex: 1, itemsPerPage: 0, Resources: [] }));
export const POST = scim(async () => { throw new ScimError(501, "그룹 푸시는 지원하지 않아요. SSO 의 그룹 → 역할 매핑을 써 주세요."); });
