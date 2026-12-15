import { notFound, redirect } from "next/navigation";
import { apiUrl } from "@aude/core/env";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { SERVICES } from "../services";
import { Storage } from "./Storage";
import { Cron, Monitor } from "./Automation";
import { Queue, Data } from "./Store";
import { Secrets, Keys, Logs } from "./Security";

type P = { params: Promise<{ service: string }> };
export async function generateMetadata({ params }: P) { const { service } = await params; return { title: SERVICES.find((s) => s.id === service)?.name ?? "클라우드" }; }
export default async function Page({ params }: P) {
  const { service } = await params;
  if (!SERVICES.some((s) => s.id === service)) notFound();
  if (!(await getUser())) redirect(await backTo(`/cloud/${service}`));
  const api = apiUrl();
  const V = { storage: <Storage api={api} />, cron: <Cron />, monitor: <Monitor />, queue: <Queue />, data: <Data />, secrets: <Secrets />, keys: <Keys api={api} />, logs: <Logs /> }[service as "storage"];
  return <Shell><div className="mx-auto max-w-5xl">{V}</div></Shell>;
}
