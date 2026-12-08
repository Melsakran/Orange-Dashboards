import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OpsRequestsView } from "@/components/ops/ops-requests-view";
import { emptyOpsDataset } from "@/lib/ops/types";
import { makeOpsRequest } from "./fixtures/ops-requests";

const refresh = vi.hoisted(() => vi.fn());
const replaceOpsRequests = vi.hoisted(() => vi.fn());
const fakeClient = vi.hoisted(() => ({ kind: "browser-client" }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => fakeClient }));
vi.mock("@/lib/ops/mutations", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/ops/mutations")>(),
  replaceOpsRequests,
}));

const sampleCsv = readFileSync(resolve(import.meta.dirname, "fixtures/ops-requests-sample.csv"));
const mergeCsv = readFileSync(resolve(import.meta.dirname, "fixtures/ops-requests-merge-sample.csv"));
const emptyDataset = emptyOpsDataset();

function selectTeam(name: string) {
  return userEvent.click(
    within(screen.getByRole("group", { name: "Team" })).getByRole("button", { name }),
  );
}

function chooseFile() {
  return screen.getByLabelText(/^Choose a CSV or Excel file to upload for /);
}

describe("Ops Requests upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    replaceOpsRequests.mockResolvedValue("upload-1");
  });

  it("shows Upload only to admins", () => {
    const { rerender } = render(<OpsRequestsView dataset={emptyDataset} isAdmin={false} />);
    expect(screen.queryByRole("button", { name: "Upload" })).not.toBeInTheDocument();
    rerender(<OpsRequestsView dataset={emptyDataset} isAdmin />);
    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
  });

  it("previews a valid file and cancels without saving", async () => {
    const user = userEvent.setup();
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);

    await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));

    const dialog = await screen.findByRole("dialog", { name: "export.csv" });
    expect(dialog).toHaveTextContent("19 requests found — 0 open, 0 in progress, 0 pending, 19 closed · 0 deployments · 19 issues · 0 adhoc");
    expect(dialog).toHaveTextContent("Replacing will update imported Deployments and Issues. Adhoc requests stay as they are. Manually added items are kept.");

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(replaceOpsRequests).not.toHaveBeenCalled();
  });

  it("warns when manual items share an Interaction ID with the file and says they are replaced", async () => {
    const user = userEvent.setup();
    const dataset = {
      ...emptyDataset,
      requests: [
        makeOpsRequest({ interactionId: "SD1265202", source: "manual" }),
        makeOpsRequest({ interactionId: "SD1265508", source: "manual" }),
        makeOpsRequest({ interactionId: "MANUAL-ONLY", source: "manual" }),
        makeOpsRequest({ interactionId: "SD1265203", source: "import" }),
      ],
    };
    render(<OpsRequestsView dataset={dataset} isAdmin />);

    await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "export.csv" });
    expect(dialog).toHaveTextContent(
      "2 manually added items with the same Interaction ID will be replaced by the file's rows.",
    );
    expect(dialog).not.toHaveTextContent("Manually added items are kept.");
  });

  it("uses the singular for one colliding manual item", async () => {
    const user = userEvent.setup();
    const dataset = {
      ...emptyDataset,
      requests: [makeOpsRequest({ interactionId: "SD1265202", source: "manual" })],
    };
    render(<OpsRequestsView dataset={dataset} isAdmin />);

    await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "export.csv" });
    expect(dialog).toHaveTextContent(
      "1 manually added item with the same Interaction ID will be replaced by the file's rows.",
    );
  });

  it("keeps the reassurance when no manual item collides with the file", async () => {
    const user = userEvent.setup();
    const dataset = {
      ...emptyDataset,
      requests: [makeOpsRequest({ interactionId: "MANUAL-ONLY", source: "manual" })],
    };
    render(<OpsRequestsView dataset={dataset} isAdmin />);

    await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "export.csv" });
    expect(dialog).toHaveTextContent("Manually added items are kept.");
    expect(dialog).not.toHaveTextContent("will be replaced by the file");
  });

  it("replaces the data and refreshes the page", async () => {
    const user = userEvent.setup();
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);

    await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "export.csv" });
    await user.click(within(dialog).getByRole("button", { name: "Replace data" }));

    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(replaceOpsRequests).toHaveBeenCalledWith(fakeClient, "operations", "export.csv", expect.any(Array));
    expect(replaceOpsRequests.mock.calls[0][3]).toHaveLength(19);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the dialog open with Retry when saving fails", async () => {
    const user = userEvent.setup();
    replaceOpsRequests.mockRejectedValueOnce(new Error("Upload failed: timeout"));
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);

    await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "export.csv" });
    await user.click(within(dialog).getByRole("button", { name: "Replace data" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Upload failed: timeout");
    await user.click(within(dialog).getByRole("button", { name: "Retry" }));
    await vi.waitFor(() => expect(replaceOpsRequests).toHaveBeenCalledTimes(2));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps the dialog open when closed during a save", async () => {
    const user = userEvent.setup();
    let finishSave: (value: string) => void = () => {};
    replaceOpsRequests.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        finishSave = resolve;
      }),
    );
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);

    await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "export.csv" });
    await user.click(within(dialog).getByRole("button", { name: "Replace data" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "export.csv" })).toBeInTheDocument();

    finishSave("upload-1");
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("lists every failing row", async () => {
    const user = userEvent.setup();
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);
    const header =
      "Interaction ID,Status,Assignment Time,Title,Request Title,Description,Requestor Name,Close Date,Closure Code,Closure Comments,Assigned To";
    const rows = Array.from(
      { length: 60 },
      (_, index) => `SD${index + 1},Resolved,1/2/2026,Title,,,,,,,`,
    );
    const csv = `${header}\n${rows.join("\n")}\n`;

    await user.upload(chooseFile(), new File([csv], "bad.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "bad.csv" });
    const items = within(within(dialog).getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(60);
    expect(items[0]).toHaveTextContent(
      'Row 2 (SD1): Unrecognized status "Resolved". Use Open, In Progress, Pending, or Closed.',
    );
    expect(items[59]).toHaveTextContent(/^Row 61 \(SD60\): Unrecognized status/);
  });

  it("previews the new template with its merge request count", async () => {
    const user = userEvent.setup();
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);

    await user.upload(chooseFile(), new File([mergeCsv], "export (22).csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "export (22).csv" });
    expect(dialog).toHaveTextContent(
      "28 requests found — 0 open, 2 in progress, 0 pending, 26 closed · 21 deployments · 7 issues · 0 adhoc",
    );
  });

  it("lists validation problems and offers no way to save", async () => {
    const user = userEvent.setup();
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);
    const csv = "Interaction ID,Status\nSD1,Open\n";

    await user.upload(chooseFile(), new File([csv], "partial.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "partial.csv" });
    expect(dialog).toHaveTextContent("This file can't be uploaded");
    expect(dialog).toHaveTextContent("Missing columns: Assignment Time, Request Title");
    expect(within(dialog).queryByRole("button", { name: "Replace data" })).not.toBeInTheDocument();
  });

  it("rejects a file with headers but no requests", async () => {
    const user = userEvent.setup();
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);
    const csv =
      "Interaction ID,Status,Assignment Time,Title,Request Title,Description,Requestor Name,Close Date,Closure Code,Closure Comments,Assigned To\n";

    await user.upload(chooseFile(), new File([csv], "empty.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "empty.csv" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("The file has no requests.");
    expect(dialog).not.toHaveTextContent("Row 0");
    expect(within(dialog).queryByRole("button", { name: "Replace data" })).not.toBeInTheDocument();
  });

  it("rejects a CSV with an unclosed quote", async () => {
    const user = userEvent.setup();
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);

    await user.upload(chooseFile(), new File(['id,desc\n1,"open'], "quote.csv", { type: "text/csv" }));
    const dialog = await screen.findByRole("dialog", { name: "quote.csv" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("The CSV has an unclosed quote.");
    expect(within(dialog).queryByRole("button", { name: "Replace data" })).not.toBeInTheDocument();
  });

  it("rejects unsupported file types", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<OpsRequestsView dataset={emptyDataset} isAdmin />);

    await user.upload(chooseFile(), new File(["hello"], "notes.txt", { type: "text/plain" }));
    const dialog = await screen.findByRole("dialog", { name: "notes.txt" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Upload a .csv or .xlsx file.");
  });

  describe("per team", () => {
    it("uploads for Operations by default and names the team in the preview", async () => {
      const user = userEvent.setup();
      render(<OpsRequestsView dataset={emptyDataset} isAdmin />);

      await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
      const dialog = await screen.findByRole("dialog", { name: "export.csv" });
      expect(dialog).toHaveTextContent("Upload for Operations");
      expect(dialog).toHaveTextContent(
        "Replacing will update imported Deployments and Issues. Adhoc requests stay as they are. Manually added items are kept.",
      );
    });

    it("uploads for the selected team: preview names it, shows category counts, and the save sends it", async () => {
      const user = userEvent.setup();
      render(<OpsRequestsView dataset={emptyDataset} isAdmin />);
      await selectTeam("Data Analytics");

      expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
      await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
      const dialog = await screen.findByRole("dialog", { name: "export.csv" });
      expect(dialog).toHaveTextContent("Upload for Data Analytics");
      expect(dialog).toHaveTextContent(
        "19 requests found — 0 open, 0 in progress, 0 pending, 19 closed · 0 new dashboard · 0 new report · 0 adhoc report · 19 other",
      );
      expect(dialog).toHaveTextContent(
        "Replacing will update all imported Data Analytics requests.",
      );

      await user.click(within(dialog).getByRole("button", { name: "Replace data" }));
      await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
      expect(replaceOpsRequests).toHaveBeenCalledWith(
        fakeClient,
        "data_analytics",
        "export.csv",
        expect.any(Array),
      );
      expect(replaceOpsRequests.mock.calls[0][3].every((row: { isMergeRequest: boolean }) => !row.isMergeRequest)).toBe(
        true,
      );
    });

    it("counts only the selected team's manual items as collisions", async () => {
      const user = userEvent.setup();
      const dataset = {
        ...emptyDataset,
        requests: [
          makeOpsRequest({ interactionId: "SD1265202", source: "manual", team: "operations" }),
          makeOpsRequest({ interactionId: "SD1265508", source: "manual", team: "operations" }),
          makeOpsRequest({ interactionId: "SD1265508", source: "manual", team: "data_analytics" }),
        ],
      };
      render(<OpsRequestsView dataset={dataset} isAdmin />);

      await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
      let dialog = await screen.findByRole("dialog", { name: "export.csv" });
      expect(dialog).toHaveTextContent("2 manually added items with the same Interaction ID");
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

      await selectTeam("Data Analytics");
      await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
      dialog = await screen.findByRole("dialog", { name: "export.csv" });
      expect(dialog).toHaveTextContent("1 manually added item with the same Interaction ID");
    });

    it("keeps the reassurance when the other team's manual items collide", async () => {
      const user = userEvent.setup();
      const dataset = {
        ...emptyDataset,
        requests: [makeOpsRequest({ interactionId: "SD1265202", source: "manual", team: "operations" })],
      };
      render(<OpsRequestsView dataset={dataset} isAdmin />);
      await selectTeam("Data Analytics");

      await user.upload(chooseFile(), new File([sampleCsv], "export.csv", { type: "text/csv" }));
      const dialog = await screen.findByRole("dialog", { name: "export.csv" });
      expect(dialog).toHaveTextContent("Manually added items are kept.");
      expect(dialog).not.toHaveTextContent("will be replaced by the file");
    });
  });
});
