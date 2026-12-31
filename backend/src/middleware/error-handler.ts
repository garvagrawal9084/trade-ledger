import type { ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { ApiError } from "../utils/api-error.ts";

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
    return new ApiError(400, "VALIDATION_ERROR", "Request data failed validation.");
  }
  if (error instanceof mongoose.Error.VersionError || error instanceof mongoose.Error.DocumentNotFoundError) {
    return new ApiError(409, "CONFLICT", "The record changed. Refresh it and try again.");
  }
  if (error instanceof mongoose.mongo.MongoServerError) {
    if (error.code === 11000) {
      return new ApiError(409, "CONFLICT", "A record with that unique value already exists.");
    }
    if (error.code === 121) {
      return new ApiError(400, "VALIDATION_ERROR", "The database rejected the record.");
    }
  }
  if (
    error instanceof mongoose.mongo.MongoNetworkError ||
    error instanceof mongoose.mongo.MongoServerSelectionError ||
    error instanceof mongoose.Error.MongooseServerSelectionError ||
    error instanceof mongoose.mongo.MongoOperationTimeoutError ||
    (error instanceof Error && error.name === "MongoWaitQueueTimeoutError")
  ) {
    return new ApiError(503, "DATABASE_UNAVAILABLE", "The database is temporarily unavailable.");
  }

  if (typeof error === "object" && error !== null && "type" in error) {
    if (error.type === "entity.parse.failed") {
      return new ApiError(400, "INVALID_JSON", "Request body must contain valid JSON.");
    }
    if (error.type === "entity.too.large") {
      return new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
    }
    if (error.type === "encoding.unsupported" || error.type === "charset.unsupported") {
      return new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "The request encoding is unsupported.");
    }
  }

  if (mongoose.connection.readyState !== 1) {
    return new ApiError(503, "DATABASE_UNAVAILABLE", "The database is temporarily unavailable.");
  }
  return new ApiError(500, "INTERNAL_ERROR", "An unexpected server error occurred.");
}

export const errorHandler: ErrorRequestHandler = (error, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const { status, code, message } = toApiError(error);
  const requestId = response.locals.requestId;

  // Never log request bodies, query values, connection strings or raw errors.
  console.error("[api] Request failed", {
    requestId,
    method: request.method,
    resource: response.locals.resource,
    route: request.route?.path,
    status,
    code,
    errorType: error instanceof Error ? error.name : "UnknownError",
  });

  response.status(status).json({ error: { code, message, requestId } });
};
