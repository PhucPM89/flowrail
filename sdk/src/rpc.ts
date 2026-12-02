import type { ProtocolStatsDTO, StreamDTO, UnlockCalendarDTO } from "./types.js";

export interface FlowrailClientOptions {
  rpcUrl: string;
  realmPkgPath: string;
}

function encodeBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeBase64(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Unwraps GnoVM `vm/qeval` string output format: `("...escaped..." string)`.
 */
function parseQEvalString(raw: string): string {
  const trimmed = raw.trim();
  const start = trimmed.indexOf('"');
  const end = trimmed.lastIndexOf('"');
  if (start === -1 || end <= start) {
    throw new Error(`Unexpected qeval string output: ${trimmed}`);
  }
  return JSON.parse(trimmed.slice(start, end + 1)) as string;
}

export class FlowrailClient {
  public readonly rpcUrl: string;
  public readonly realmPkgPath: string;

  constructor(opts: FlowrailClientOptions) {
    this.rpcUrl = opts.rpcUrl.replace(/\/$/, "");
    this.realmPkgPath = opts.realmPkgPath;
  }

  private async abciQuery(path: string, data: string): Promise<string> {
    const res = await fetch(this.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "abci_query",
        params: { path, data: encodeBase64(data) },
      }),
    });
    if (!res.ok) {
      throw new Error(`RPC HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      result?: { response?: { ResponseBase?: { Data?: string; Error?: unknown } } };
      error?: { message?: string };
    };
    if (json.error) {
      throw new Error(json.error.message || "RPC error");
    }
    const resp = json.result?.response?.ResponseBase;
    if (resp?.Error) {
      throw new Error(`ABCI error: ${JSON.stringify(resp.Error)}`);
    }
    if (!resp?.Data) return "";
    return decodeBase64(resp.Data);
  }

  async qeval(expr: string): Promise<string> {
    return this.abciQuery("vm/qeval", `${this.realmPkgPath}.${expr}`);
  }

  async qrender(renderPath = ""): Promise<string> {
    return this.abciQuery("vm/qrender", `${this.realmPkgPath}:${renderPath}`);
  }

  async getStats(): Promise<ProtocolStatsDTO> {
    const raw = await this.qeval("GetStatsJSON()");
    return JSON.parse(parseQEvalString(raw)) as ProtocolStatsDTO;
  }

  async listStreams(offset = 0, limit = 50): Promise<StreamDTO[]> {
    const raw = await this.qeval(`ListStreamsJSON(${offset}, ${limit})`);
    return JSON.parse(parseQEvalString(raw)) as StreamDTO[];
  }

  async getStream(id: number): Promise<StreamDTO> {
    const raw = await this.qeval(`GetStreamJSON(${id})`);
    return JSON.parse(parseQEvalString(raw)) as StreamDTO;
  }

  async listUserStreams(addr: string, role: "all" | "sender" | "recipient" = "all"): Promise<StreamDTO[]> {
    const raw = await this.qeval(`ListUserStreamsJSON("${addr}", "${role}")`);
    return JSON.parse(parseQEvalString(raw)) as StreamDTO[];
  }

  async getUnlockCalendar(assetKey = "ugnot"): Promise<UnlockCalendarDTO> {
    const raw = await this.qeval(`GetUnlockCalendarJSON("${assetKey}")`);
    return JSON.parse(parseQEvalString(raw)) as UnlockCalendarDTO;
  }

  async getUnlockCalendarPage(
    assetKey = "ugnot",
    offset = 0,
    limit = 100
  ): Promise<{ calendar: UnlockCalendarDTO; nextOffset: number; done: boolean }> {
    const raw = await this.qeval(`GetUnlockCalendarPageJSON("${assetKey}", ${offset}, ${limit})`);
    return JSON.parse(parseQEvalString(raw)) as { calendar: UnlockCalendarDTO; nextOffset: number; done: boolean };
  }

  async getDailyUnlockSchedule(
    assetKey = "ugnot",
    startDay = 0,
    numDays = 30
  ): Promise<{
    assetKey: string;
    symbol: string;
    decimals: number;
    startDay: number;
    buckets: { day: number; dayStartUnix: number; amount: string }[];
  }> {
    const raw = await this.qeval(`GetDailyUnlockScheduleJSON("${assetKey}", ${startDay}, ${numDays})`);
    return JSON.parse(parseQEvalString(raw));
  }
}
