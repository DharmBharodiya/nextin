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

const offerId = "a0000000-0000-4000-8000-000000000002";
const claim = { id: "a0000000-0000-4000-8000-000000000003", offerId, referenceCode: "a0000000-0000-4000-8000-000000000004", confirmedAt: "2026-10-14T12:00:00.000Z" };
const offered: QueueSnapshot = { ...joined, entry: { ...joined.entry!, status: "offered" },
  admission: { serverNow: "2026-10-14T12:00:00.000Z", soldOut: false, offer: { id: offerId, status: "active", expiresAt: "2026-10-14T12:05:00.000Z" }, claim: null } };
const confirmed: QueueSnapshot = { ...offered, canJoin: false, entry: { ...offered.entry!, status: "confirmed" },
  admission: { ...offered.admission!, soldOut: true, offer: { ...offered.admission!.offer!, status: "claimed" }, claim } };
it.each([new Error("Response lost"), new DOMException("Request aborted", "AbortError")])(
  "recovers a committed join after a lost/aborted response through one read without another POST", async failure => {
    render(<WaitingRoom initial={initial} />);
    await waitFor(() => expect(fetchQueue).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByRole("button", { name: "Join the queue" })).toBeEnabled());
    fetchQueue.mockRejectedValueOnce(failure).mockResolvedValue(response(joined));
    fireEvent.click(screen.getByRole("button", { name: "Join the queue" }));
    await waitFor(() => expect(screen.getByTestId("queue-number")).toHaveTextContent("#42"));
    expect(fetchQueue.mock.calls.map(call => call[1].method)).toEqual(["GET", "POST", "GET"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
it("recovers a saved membership when joining returns a server error after committing", async () => {
  render(<WaitingRoom initial={initial} />);
  await waitFor(() => expect(fetchQueue).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByRole("button", { name: "Join the queue" })).toBeEnabled());
  fetchQueue.mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValue(response(joined));
  fireEvent.click(screen.getByRole("button", { name: "Join the queue" }));
  await waitFor(() => expect(screen.getByTestId("queue-number")).toHaveTextContent("#42"));
  expect(fetchQueue.mock.calls.map(call => call[1].method)).toEqual(["GET", "POST", "GET"]);
});
it("recovers the durable confirmation after a claim response is lost", async () => {
  fetchQueue.mockResolvedValue(response(offered));
  render(<WaitingRoom initial={offered} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Claim invitation" })).toBeEnabled());
  fetchQueue.mockRejectedValueOnce(new Error("Response lost")).mockResolvedValue(response(confirmed));
  fireEvent.click(screen.getByRole("button", { name: "Claim invitation" }));
  await waitFor(() => expect(screen.getByTestId("claim-reference")).toHaveTextContent(claim.referenceCode));
  expect(fetchQueue.mock.calls.map(call => call[1].method)).toEqual(["GET", "POST", "GET"]);
});
it("stops automatic recovery after a failed read and never invents a confirmation", async () => {
  fetchQueue.mockResolvedValue(response(offered));
  render(<WaitingRoom initial={offered} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Claim invitation" })).toBeEnabled());
  fetchQueue.mockRejectedValue(new Error("Network unavailable"));
  fireEvent.click(screen.getByRole("button", { name: "Claim invitation" }));
  await waitFor(() => expect(fetchQueue).toHaveBeenCalledTimes(3));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("last saved place"));
  expect(screen.queryByTestId("claim-reference")).toBeNull();
  expect(screen.getByTestId("queue-number")).toHaveTextContent("#42");
  expect(fetchQueue.mock.calls.map(call => call[1].method)).toEqual(["GET", "POST", "GET"]);
});
it("hides private state if recovery discovers that the verified session expired", async () => {
  fetchQueue.mockResolvedValue(response(offered));
  render(<WaitingRoom initial={offered} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Claim invitation" })).toBeEnabled());
  fetchQueue.mockRejectedValueOnce(new Error("Response lost")).mockResolvedValue(response(initial, 401));
  fireEvent.click(screen.getByRole("button", { name: "Claim invitation" }));
  await waitFor(() => expect(screen.getByRole("link", { name: "Sign in again" })).toBeVisible());
  expect(screen.queryByTestId("queue-number")).toBeNull();
  expect(screen.queryByTestId("claim-reference")).toBeNull();
});
it("claims the recipient's current offer with an empty body and saves the real reference", async () => {
  fetchQueue.mockResolvedValue(response(offered));
  render(<WaitingRoom initial={offered} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Claim invitation" })).toBeEnabled());
  fetchQueue.mockImplementation((url: string) => url.includes("/claim")
    ? { ok: true, status: 201, json: async () => ({ claim, created: true }) } : response(confirmed));
  fireEvent.click(screen.getByRole("button", { name: "Claim invitation" }));
  await waitFor(() => expect(screen.getByTestId("claim-reference")).toHaveTextContent(claim.referenceCode));
  expect(fetchQueue.mock.calls.find(call => call[0].includes("/claim"))?.[1]).toMatchObject({ method: "POST", body: "{}", credentials: "same-origin" });
  expect(screen.getByRole("heading", { name: "Invitation confirmed." })).toBeVisible();
});
it("shows the database deadline as a visual countdown without inventing progress", async () => {
  fetchQueue.mockResolvedValue(response(offered));
  render(<WaitingRoom initial={offered} />);
  expect(screen.getByTestId("offer-countdown")).toHaveTextContent("5:00");
  expect(screen.getByText("The server verifies the deadline when you claim.")).toBeVisible();
});
it("expired offers retain their number without a claim action", () => {
  render(<WaitingRoom initial={{ ...offered, entry: { ...offered.entry!, status: "expired" }, admission: { ...offered.admission!, offer: { ...offered.admission!.offer!, status: "expired" } } }} />);
  expect(screen.getByRole("heading", { name: "Your offer expired." })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Claim invitation" })).toBeNull();
  expect(screen.getByTestId("queue-number")).toHaveTextContent("#42");
});
it("sold-out launches cannot create new entries and expose no invented reference", () => {
  render(<WaitingRoom initial={{ ...initial, canJoin: false, admission: { ...offered.admission!, soldOut: true, offer: null, claim: null } }} />);
  expect(screen.getByRole("heading", { name: "This launch is sold out." })).toBeVisible();
  expect(screen.getByRole("button", { name: "Join the queue" })).toBeDisabled();
  expect(screen.queryByTestId("claim-reference")).toBeNull();
});
it("expired sessions also hide persistent confirmation references", async () => {
  fetchQueue.mockResolvedValue(response(initial, 401));
  render(<WaitingRoom initial={confirmed} />);
  await waitFor(() => expect(screen.getByRole("link", { name: "Sign in again" })).toBeVisible());
  expect(screen.queryByTestId("claim-reference")).toBeNull();
});
it("failed claims keep the saved entry and provide recovery without false confirmation", async () => {
  fetchQueue.mockResolvedValue(response(offered));
  render(<WaitingRoom initial={offered} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Claim invitation" })).toBeEnabled());
  fetchQueue.mockResolvedValue({ ok: false, status: 503 });
  fireEvent.click(screen.getByRole("button", { name: "Claim invitation" }));
  await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
  expect(screen.queryByTestId("claim-reference")).toBeNull();
  expect(screen.getByTestId("queue-number")).toHaveTextContent("#42");
});
it("background refreshes do not pretend a claim is in progress", async () => {
  let finish!: (value: ReturnType<typeof response>) => void;
  fetchQueue.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<WaitingRoom initial={offered} />);
  await waitFor(() => expect(fetchQueue).toHaveBeenCalledOnce());
  expect(screen.getByRole("button", { name: "Claim invitation" })).toBeDisabled();
  expect(document.querySelector("main")).toHaveAttribute("aria-busy", "false");
  expect(screen.queryByRole("button", { name: "Confirming your invitation…" })).toBeNull();
  await act(async () => finish(response(offered)));
});
