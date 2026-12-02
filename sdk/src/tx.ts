import type { GnoCallMessage } from "./types.js";

export function buildCreateLinearMsg(params: {
  caller: string;
  pkgPath: string;
  recipient: string;
  assetKey: string;
  amount: string;
  start: number;
  end: number;
  cancelable: boolean;
  pausable: boolean;
  transferable: boolean;
  memo: string;
}): GnoCallMessage {
  const isNative = !params.assetKey || params.assetKey === "ugnot";
  return {
    type: "/vm.m_call",
    value: {
      caller: params.caller,
      send: isNative ? `${params.amount}ugnot` : "",
      pkg_path: params.pkgPath,
      func: "CreateLinear",
      args: [
        params.recipient,
        isNative ? "ugnot" : params.assetKey,
        params.amount,
        String(params.start),
        String(params.end),
        String(params.cancelable),
        String(params.pausable),
        String(params.transferable),
        params.memo,
      ],
    },
  };
}

export function buildCreateCliffMsg(params: {
  caller: string;
  pkgPath: string;
  recipient: string;
  assetKey: string;
  amount: string;
  start: number;
  cliff: number;
  cliffAmount: string;
  end: number;
  cancelable: boolean;
  pausable: boolean;
  transferable: boolean;
  memo: string;
}): GnoCallMessage {
  const isNative = !params.assetKey || params.assetKey === "ugnot";
  return {
    type: "/vm.m_call",
    value: {
      caller: params.caller,
      send: isNative ? `${params.amount}ugnot` : "",
      pkg_path: params.pkgPath,
      func: "CreateCliff",
      args: [
        params.recipient,
        isNative ? "ugnot" : params.assetKey,
        params.amount,
        String(params.start),
        String(params.cliff),
        params.cliffAmount,
        String(params.end),
        String(params.cancelable),
        String(params.pausable),
        String(params.transferable),
        params.memo,
      ],
    },
  };
}

export function buildCreateExponentialMsg(params: {
  caller: string;
  pkgPath: string;
  recipient: string;
  assetKey: string;
  amount: string;
  start: number;
  end: number;
  power: 2 | 3 | 4;
  cancelable: boolean;
  pausable: boolean;
  transferable: boolean;
  memo: string;
}): GnoCallMessage {
  const isNative = !params.assetKey || params.assetKey === "ugnot";
  return {
    type: "/vm.m_call",
    value: {
      caller: params.caller,
      send: isNative ? `${params.amount}ugnot` : "",
      pkg_path: params.pkgPath,
      func: "CreateExponential",
      args: [
        params.recipient,
        isNative ? "ugnot" : params.assetKey,
        params.amount,
        String(params.start),
        String(params.end),
        String(params.power),
        String(params.cancelable),
        String(params.pausable),
        String(params.transferable),
        params.memo,
      ],
    },
  };
}

export function buildCreateTrancheMsg(params: {
  caller: string;
  pkgPath: string;
  recipient: string;
  assetKey: string;
  totalAmount: string;
  start: number;
  end: number;
  unlockAtsCSV: string;
  amountsCSV: string;
  approvalsCSV: string;
  cancelable: boolean;
  transferable: boolean;
  memo: string;
}): GnoCallMessage {
  const isNative = !params.assetKey || params.assetKey === "ugnot";
  return {
    type: "/vm.m_call",
    value: {
      caller: params.caller,
      send: isNative ? `${params.totalAmount}ugnot` : "",
      pkg_path: params.pkgPath,
      func: "CreateTranche",
      args: [
        params.recipient,
        isNative ? "ugnot" : params.assetKey,
        String(params.start),
        String(params.end),
        params.unlockAtsCSV,
        params.amountsCSV,
        params.approvalsCSV,
        String(params.cancelable),
        String(params.transferable),
        params.memo,
      ],
    },
  };
}

export function buildBatchCreateLinearMsg(params: {
  caller: string;
  pkgPath: string;
  recipients: string[];
  amounts: string[];
  assetKey: string;
  start: number;
  end: number;
  cancelable: boolean;
  pausable: boolean;
  transferable: boolean;
  memo: string;
}): GnoCallMessage {
  const isNative = !params.assetKey || params.assetKey === "ugnot";
  const total = params.amounts.reduce((acc, a) => acc + BigInt(a), 0n).toString();
  return {
    type: "/vm.m_call",
    value: {
      caller: params.caller,
      send: isNative ? `${total}ugnot` : "",
      pkg_path: params.pkgPath,
      func: "BatchCreateLinear",
      args: [
        params.recipients.join(","),
        params.amounts.join(","),
        isNative ? "ugnot" : params.assetKey,
        String(params.start),
        String(params.end),
        String(params.cancelable),
        String(params.pausable),
        String(params.transferable),
        params.memo,
      ],
    },
  };
}

export function buildSimpleStreamActionMsg(
  caller: string,
  pkgPath: string,
  func: "WithdrawMax" | "WithdrawFor" | "Pause" | "Resume" | "Cancel",
  streamId: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: { caller, send: "", pkg_path: pkgPath, func, args: [String(streamId)] },
  };
}

export function buildSplitStreamMsg(
  caller: string,
  pkgPath: string,
  streamId: number,
  newRecipient: string,
  bps: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: pkgPath,
      func: "SplitStream",
      args: [String(streamId), newRecipient, String(bps)],
    },
  };
}

export function buildApproveMilestoneMsg(
  caller: string,
  pkgPath: string,
  streamId: number,
  trancheIndex: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: pkgPath,
      func: "ApproveMilestone",
      args: [String(streamId), String(trancheIndex)],
    },
  };
}

export function buildFusdApproveMsg(
  caller: string,
  fusdPkgPath: string,
  spender: string,
  amount: string
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: fusdPkgPath,
      func: "Approve",
      args: [spender, amount],
    },
  };
}

export function buildFusdFaucetMsg(
  caller: string,
  fusdPkgPath: string,
  amount = "1000000000"
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: fusdPkgPath,
      func: "Faucet",
      args: [amount],
    },
  };
}
