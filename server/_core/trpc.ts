import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { checkStaffProcedure, isStaffPreview } from "./staffStaging";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

const timing = t.middleware(async ({ path, type, ctx, next }) => {
  if (isStaffPreview()) checkStaffProcedure(path, Boolean(ctx.user));
  const startedAt = Date.now();
  const result = await next();
  console.info("[perf] trpc", {
    path,
    type,
    ms: Date.now() - startedAt,
    ok: result.ok,
  });
  return result;
});

export const router = t.router;
export const publicProcedure = t.procedure.use(timing);

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(timing).use(requireUser);

export const adminProcedure = t.procedure.use(timing).use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
