import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { WorkflowError } from "./errors.js";

export const handleHttpError: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof WorkflowError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({
      error:
        "Check " +
        (error.issues[0]?.path.join(".") || "the submitted values") +
        ".",
    });
    return;
  }
  if (
    typeof error === "object" &&
    error &&
    "status" in error &&
    (error.status === 400 || error.status === 413)
  ) {
    res.status(error.status).json({ error: "Invalid or oversized request." });
    return;
  }
  res.status(500).json({
    error: "The request could not be completed. Try again shortly.",
  });
};
