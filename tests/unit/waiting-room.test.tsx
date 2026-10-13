import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WaitingRoom } from "@/components/queue/waiting-room";
import type { QueueSnapshot } from "@/lib/queue";

const initial: QueueSnapshot = {
  drop: { slug: "test-launch", title: "A thoughtful launch", capacity: 25, startsAt: "2026-01-01T12:00:00.000Z", status: "live", visualTheme: "minimal" },
  entry: null, waitingAhead: null, canJoin: true,
};
const joined: QueueSnapshot = { ...initial, entry: { id: "a0000000-0000-4000-8000-000000000001", entryNumber: 42, status: "waiting", joinedAt: "2026-10-12T12:00:00.000Z" }, waitingAhead: 7 };
const fetchQueue = vi.fn();
function response(queue: QueueSnapshot, status = 200) {
  return { ok: status < 400, status, json: async () => ({ queue }) };
}
beforeEach(() => {
  vi.stubGlobal("fetch", fetchQueue);
  fetchQueue.mockReset().mockResolvedValue(response(initial));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("joins with an empty body and shows only the server-assigned saved number", async () => {
  render(<WaitingRoom initial={initial} />);
  await waitFor(() => expect(fetchQueue).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByRole("button", { name: "Join the queue" })).toBeEnabled());
  fetchQueue.mockResolvedValue(response(joined, 201));
  fireEvent.click(screen.getByRole("button", { name: "Join the queue" }));
  await waitFor(() => expect(screen.getByTestId("queue-number")).toHaveTextContent("#42"));
  expect(fetchQueue.mock.calls[1][1]).toMatchObject({ method: "POST", body: "{}", credentials: "same-origin", cache: "no-store" });
  expect(screen.queryByRole("button", { name: "Join the queue" })).toBeNull();
  expect(screen.getByText("Waiting")).toBeVisible();
  expect(screen.getByText("7", { exact: true })).toBeVisible();
});
it("preserves the last database snapshot on failed updates and retries successfully", async () => {
  fetchQueue.mockRejectedValue(new Error("network failed"));
  render(<WaitingRoom initial={joined} />);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("last saved place"));
  expect(screen.getByTestId("queue-number")).toHaveTextContent("#42");
  fetchQueue.mockResolvedValue(response(joined));
  fireEvent.click(screen.getByRole("button", { name: "Retry status" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(screen.getByTestId("queue-number")).toHaveTextContent("#42");
});
it("hides private entry data when the session expires and retains the sign-in destination", async () => {
  fetchQueue.mockResolvedValue(response(initial, 401));
  render(<WaitingRoom initial={joined} />);
  await waitFor(() => expect(screen.getByRole("link", { name: "Sign in again" })).toBeVisible());
  expect(screen.queryByTestId("queue-number")).toBeNull();
  expect(screen.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/login?next=%2Fd%2Ftest-launch%2Fstatus");
});
it("marks offline data clearly, disables mutations, and checks again after reconnecting", async () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  fetchQueue.mockResolvedValue(response(joined));
  render(<WaitingRoom initial={joined} />);
  expect(screen.getByRole("status")).toHaveTextContent("offline");
  expect(screen.getByRole("button", { name: "Refresh status" })).toBeDisabled();
  expect(fetchQueue).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  act(() => window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(fetchQueue).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
});
it("scheduled and paused launches cannot create new entries", () => {
  render(<WaitingRoom initial={{ ...initial, canJoin: false, drop: { ...initial.drop, status: "paused" } }} />);
  expect(screen.getByRole("button", { name: "Join the queue" })).toBeDisabled();
  expect(screen.getByText(/New entries are closed/)).toBeVisible();
});
it("does not replace a saved number with malformed server data", async () => {
  fetchQueue.mockResolvedValue(response({ ...joined, waitingAhead: null }));
  render(<WaitingRoom initial={joined} />);
  await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
  expect(screen.getByTestId("queue-number")).toHaveTextContent("#42");
});
