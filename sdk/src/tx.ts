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

export function buildSetCancelDeadlineMsg(
  caller: string,
  pkgPath: string,
  streamId: number,
  deadlineUnix: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: pkgPath,
      func: "SetCancelDeadline",
      args: [String(streamId), String(deadlineUnix)],
    },
  };
}

export function buildTopUpMsg(
  caller: string,
  pkgPath: string,
  streamId: number,
  addAmount: string,
  isNative: boolean
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: isNative ? `${addAmount}ugnot` : "",
      pkg_path: pkgPath,
      func: "TopUp",
      args: [String(streamId), addAmount],
    },
  };
}

export function buildTransferRecipientMsg(
  caller: string,
  pkgPath: string,
  streamId: number,
  newRecipient: string
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: pkgPath,
      func: "TransferStream",
      args: [String(streamId), newRecipient],
    },
  };
}

// ---- FlowDAO Cross-Realm Governance Tx Builders ----

export function buildDAOFundTreasuryMsg(
  caller: string,
  daoPkgPath: string,
  amountUgnot: string
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: `${amountUgnot}ugnot`,
      pkg_path: daoPkgPath,
      func: "FundTreasury",
      args: [],
    },
  };
}

export function buildDAOProposeStreamMsg(params: {
  caller: string;
  daoPkgPath: string;
  recipient: string;
  amountUgnot: string;
  durationSec: number;
  cancelable: boolean;
  cancelWindowSec: number;
  memo: string;
}): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller: params.caller,
      send: "",
      pkg_path: params.daoPkgPath,
      func: "ProposeStream",
      args: [
        params.recipient,
        params.amountUgnot,
        String(params.durationSec),
        String(params.cancelable),
        String(params.cancelWindowSec),
        params.memo,
      ],
    },
  };
}

export function buildDAOVoteMsg(
  caller: string,
  daoPkgPath: string,
  proposalId: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: daoPkgPath,
      func: "Vote",
      args: [String(proposalId)],
    },
  };
}

export function buildDAOExecuteProposalMsg(
  caller: string,
  daoPkgPath: string,
  proposalId: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: daoPkgPath,
      func: "ExecuteProposal",
      args: [String(proposalId)],
    },
  };
}

export function buildDAOCancelStreamMsg(
  caller: string,
  daoPkgPath: string,
  proposalId: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: daoPkgPath,
      func: "CancelDAOStream",
      args: [String(proposalId)],
    },
  };
}

export function buildSetMilestoneCommitteeMsg(
  caller: string,
  pkgPath: string,
  streamId: number,
  members: string[],
  threshold: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: pkgPath,
      func: "SetMilestoneCommittee",
      args: [String(streamId), members.join(","), String(threshold)],
    },
  };
}

export function buildDAOProposeGRC20StreamMsg(params: {
  caller: string;
  daoPkgPath: string;
  assetKey: string;
  recipient: string;
  amount: string;
  durationSec: number;
  cancelable: boolean;
  cancelWindowSec: number;
  memo: string;
}): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller: params.caller,
      send: "",
      pkg_path: params.daoPkgPath,
      func: "ProposeGRC20Stream",
      args: [
        params.assetKey,
        params.recipient,
        params.amount,
        String(params.durationSec),
        String(params.cancelable),
        String(params.cancelWindowSec),
        params.memo,
      ],
    },
  };
}

export function buildApproveOperatorMsg(
  caller: string,
  flowrailPkgPath: string,
  streamId: number,
  operatorAddr: string
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: flowrailPkgPath,
      func: "ApproveOperator",
      args: [String(streamId), operatorAddr],
    },
  };
}

// ---- GRC721 Stream Receipt Vault (flowreceipt) Tx Builders ----

/**
 * Atomic 2-message bundle (`ApproveOperator` + `Wrap`) that pulls recipient custody
 * via `TransferStreamFrom` and mints GRC721 Receipt NFT `#streamId` strictly to `caller`,
 * eliminating wrap front-running and stale-intent hijacks by construction.
 */
export function buildReceiptWrapBundleMsgs(params: {
  caller: string;
  flowrailPkgPath: string;
  receiptPkgPath: string;
  receiptVaultAddr: string;
  streamId: number;
}): GnoCallMessage[] {
  return [
    buildApproveOperatorMsg(params.caller, params.flowrailPkgPath, params.streamId, params.receiptVaultAddr),
    {
      type: "/vm.m_call",
      value: {
        caller: params.caller,
        send: "",
        pkg_path: params.receiptPkgPath,
        func: "Wrap",
        args: [String(params.streamId)],
      },
    },
  ];
}

export function buildReceiptClaimToOwnerMsg(
  caller: string,
  receiptPkgPath: string,
  streamId: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: receiptPkgPath,
      func: "ClaimToOwner",
      args: [String(streamId)],
    },
  };
}

export function buildReceiptUnwrapMsg(
  caller: string,
  receiptPkgPath: string,
  streamId: number
): GnoCallMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: receiptPkgPath,
      func: "UnwrapStream",
      args: [String(streamId)],
    },
  };
}

/**
 * Dynamically computes per-message storage deposit ceilings (`max_deposit`),
 * `gasWanted`, and realistic `onyx-1` `gasFee` (block gas price: 1 ugnot / 1,000 gas,
 * plus 25% safety headroom) so users are never overcharged or falsely rejected
 * by excessive static deposits.
 */
export function estimateTxGasAndDeposits(messages: GnoCallMessage[]): {
  messages: GnoCallMessage[];
  gasWanted: number;
  gasFee: number;
} {
  let totalGas = 0;
  const hydrated = messages.map((m) => {
    const fn = m.value.func;
    let msgGas = 15_000_000;
    let maxDep = "500000ugnot"; // 0.5 GNOT default for mutations/withdrawals/votes

    if (fn === "BatchCreateLinear") {
      const count = Math.max(1, (m.value.args[0] || "").split(",").filter(Boolean).length);
      msgGas = 10_000_000 + count * 12_000_000;
      maxDep = `${Math.min(15_000_000, 1_500_000 + count * 1_100_000)}ugnot`;
    } else if (fn === "CreateTranche") {
      msgGas = 32_000_000;
      maxDep = "2500000ugnot";
    } else if (fn === "CreateLinear" || fn === "CreateCliff" || fn === "CreateExponential") {
      msgGas = 25_000_000;
      maxDep = "2500000ugnot";
    } else if (fn === "SplitStream") {
      msgGas = 28_000_000;
      maxDep = "2500000ugnot";
    } else if (fn === "ExecuteProposal") {
      msgGas = 26_000_000;
      maxDep = "2000000ugnot";
    } else if (fn === "WithdrawMax" || fn === "WithdrawFor" || fn === "Withdraw" || fn === "Cancel") {
      msgGas = 20_000_000;
      maxDep = "500000ugnot";
    } else if (fn === "Approve" || fn === "Faucet" || fn === "FundTreasury") {
      msgGas = 10_000_000;
      maxDep = "350000ugnot";
    } else if (
      fn === "Pause" ||
      fn === "Resume" ||
      fn === "SetCancelDeadline" ||
      fn === "ApproveMilestone" ||
      fn === "TransferStream" ||
      fn === "TopUp" ||
      fn === "ApproveOperator" ||
      fn === "SetMilestoneCommittee" ||
      fn === "ProposeStream" ||
      fn === "ProposeGRC20Stream" ||
      fn === "ProposeMemberChange" ||
      fn === "VoteConfigProposal" ||
      fn === "ExecuteConfigProposal" ||
      fn === "ProposeCancelStream" ||
      fn === "VoteCancelProposal" ||
      fn === "ExecuteCancelProposal" ||
      fn === "Vote"
    ) {
      msgGas = 14_000_000;
      maxDep = "500000ugnot";
    }

    totalGas += msgGas;
    return {
      ...m,
      value: {
        max_deposit: maxDep,
        ...m.value,
      },
    };
  });

  const gasWanted = Math.max(12_000_000, totalGas);
  // onyx-1 min block gas price = 1 ugnot / 1000 gas -> add 25% headroom, floor at 25,000 ugnot (0.025 GNOT)
  const gasFee = Math.max(25_000, Math.ceil((gasWanted / 1000) * 1.25));

  return { messages: hydrated, gasWanted, gasFee };
}
