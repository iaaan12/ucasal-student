import { describe, expect, it } from "vitest";

import {
  MoodleError,
  classifyFetchFailure,
  classifyMoodleException,
  createHttpError,
  createInvalidResponseError,
} from "@/lib/moodle/errors";

describe("Moodle error classification", () => {
  it("classifies a rejected login without exposing Moodle's message", () => {
    const error = classifyMoodleException(
      { error: "Invalid login, please try again", errorcode: "invalidlogin" },
      "login",
    );

    expect(error).toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(error.message).toBe("INVALID_CREDENTIALS");
  });

  it("classifies an invalid web-service token", () => {
    const error = classifyMoodleException(
      {
        exception: "webservice_access_exception",
        errorcode: "invalidtoken",
        message: "Invalid token - token not found",
      },
      "webservice",
    );

    expect(error.code).toBe("INVALID_TOKEN");
  });

  it("classifies Moodle validuntil expiry evidence as an invalid token", () => {
    const error = classifyMoodleException(
      {
        exception: "webservice_access_exception",
        errorcode: "accessexception",
        message: "Access control exception",
        debuginfo:
          "Invalid token - token expired - check validuntil time for the token",
      },
      "webservice",
    );

    expect(error.code).toBe("INVALID_TOKEN");
  });

  it("classifies an expired session-based token as invalid", () => {
    const error = classifyMoodleException(
      {
        exception: "webservice_access_exception",
        errorcode: "accessexception",
        message: "Invalid session based token - session not found or expired",
      },
      "webservice",
    );

    expect(error.code).toBe("INVALID_TOKEN");
  });

  it("does not treat every Moodle access exception as token expiry", () => {
    const error = classifyMoodleException(
      {
        exception: "webservice_access_exception",
        errorcode: "accessexception",
        message: "Access control exception",
        debuginfo: "The web service is not available",
      },
      "webservice",
    );

    expect(error.code).toBe("MOODLE_EXCEPTION");
  });

  it("classifies aborted requests as timeouts", () => {
    expect(
      classifyFetchFailure(new DOMException("aborted", "AbortError")).code,
    ).toBe("TIMEOUT");
  });

  it("classifies fetch TypeErrors as network failures", () => {
    expect(classifyFetchFailure(new TypeError("fetch failed")).code).toBe(
      "NETWORK",
    );
  });

  it("retains an existing MoodleError classification", () => {
    const original = new MoodleError("INVALID_TOKEN");
    expect(classifyFetchFailure(original)).toBe(original);
  });

  it("classifies non-successful HTTP responses", () => {
    expect(createHttpError(503)).toMatchObject({
      code: "SERVER_ERROR",
      status: 503,
    });
  });

  it("classifies generic Moodle exceptions separately", () => {
    expect(
      classifyMoodleException(
        { exception: "moodle_exception", errorcode: "unknown" },
        "webservice",
      ).code,
    ).toBe("MOODLE_EXCEPTION");
  });

  it("distinguishes an unavailable function from a permission failure", () => {
    expect(
      classifyMoodleException(
        {
          exception: "moodle_exception",
          errorcode: "unknownfunction",
          message: "Unknown function",
        },
        "webservice",
      ),
    ).toMatchObject({
      code: "FUNCTION_NOT_AVAILABLE",
      moodleCode: "unknownfunction",
    });
    expect(
      classifyMoodleException(
        {
          exception: "required_capability_exception",
          errorcode: "nopermissions",
          message: "You do not have permission",
        },
        "webservice",
      ),
    ).toMatchObject({ code: "PERMISSION_DENIED", moodleCode: "nopermissions" });
  });

  it("classifies invalid parameters separately", () => {
    expect(
      classifyMoodleException(
        {
          exception: "invalid_parameter_exception",
          errorcode: "invalidparameter",
        },
        "webservice",
      ).code,
    ).toBe("INVALID_PARAMETER");
  });

  it("classifies invalid JSON responses", () => {
    expect(createInvalidResponseError().code).toBe("INVALID_RESPONSE");
  });
});
