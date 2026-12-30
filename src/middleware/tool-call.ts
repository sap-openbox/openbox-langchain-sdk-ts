// wrapToolCall — the enforcing tool-governance hook.
//
// ToolStarted (ENFORCE, throw-before-handler) -> tool body inside an activity
// scope (so base instrumentation correlates the tool's HTTP/DB work) ->
// ToolCompleted (telemetry; a HALT on it ends the run). A stop verdict on the start closes the orphan
// started row with a failed same-id completion AND closes the workflow before
// rethrowing. Unlike the callback surface, the middleware tool input is NOT
// enriched with the `__openbox` sentinel (Python parity).

import { toErrorInfo } from "../error-info.js";
import { buildActivityCompleted, buildActivityStarted } from "../lifecycle-events.js";
import { toJsonSafe } from "../serialization.js";
import {
  enforceCompletion,
  enforceGate,
  governanceCause,
  identityFor,
  noteCompletionVerdict,
  runGoverned,
  sendTelemetry,
  type Awaitable,
  type MiddlewareContext
} from "./context.js";
import type { ObTurn } from "./turn-state.js";
import type { ErrorInfo, EvaluationResult } from "@openbox-ai/openbox-sdk-ts";

interface ToolRequestLike {
  toolCall: { name: string; args?: Record<string, unknown>; id?: string };
}

export async function handleWrapToolCall<TReq extends ToolRequestLike, TRes>(
  ctx: MiddlewareContext,
  turn: ObTurn,
  request: TReq,
  handler: (request: TReq) => Awaitable<TRes>
): Promise<TRes> {
  const toolName = request.toolCall.name;
  const toolArgs = request.toolCall.args ?? {};

  if (ctx.options.skipToolTypes.has(toolName)) {
    return handler(request);
  }

  const activityId = globalThis.crypto.randomUUID();
  // The run is already stopping here, so the completion's own verdict is only logged.
  const sendFailed = async (error: ErrorInfo) => {
    noteCompletionVerdict(
      ctx,
      await sendToolCompleted(ctx, turn, activityId, toolName, { error }),
      toolName
    );
  };

  if (ctx.options.sendToolStartEvent) {
    await enforceGate(
      ctx,
      turn,
      buildActivityStarted({
        ...identityFor(ctx, turn),
        activityId,
        activityType: toolName,
        activityInput: [toJsonSafe(toolArgs)]
      }),
      // On a stop verdict, close the orphan started row (failed, same id).
      sendFailed
    );
  }

  let result: TRes;
  try {
    result = await runGoverned(
      ctx,
      turn,
      activityId,
      toolName,
      () => handler(request),
      sendFailed
    );
  } catch (bodyError) {
    // Record the failed completion and rethrow. For a governance stop inside
    // the body, runGoverned has already sent it and closed the workflow; any
    // other body failure is not a governance closure.
    if (governanceCause(bodyError) === null) {
      const failed = await sendToolCompleted(ctx, turn, activityId, toolName, {
        error: toErrorInfo(bodyError)
      });
      await enforceCompletion(ctx, turn, failed, toolName);
    }
    throw bodyError;
  }
  const completed = await sendToolCompleted(ctx, turn, activityId, toolName, { result });
  await enforceCompletion(ctx, turn, completed, toolName);
  return result;
}

async function sendToolCompleted(
  ctx: MiddlewareContext,
  turn: ObTurn,
  activityId: string,
  toolName: string,
  outcome: { result?: unknown; error?: ErrorInfo }
): Promise<EvaluationResult | null> {
  if (!ctx.options.sendToolEndEvent) return null;
  return sendTelemetry(
    ctx,
    buildActivityCompleted({
      ...identityFor(ctx, turn),
      activityId,
      activityType: toolName,
      result: outcome.result === undefined ? null : toJsonSafe(outcome.result),
      error: outcome.error ?? null
    })
  );
}
