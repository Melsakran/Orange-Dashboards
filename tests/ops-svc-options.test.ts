// @vitest-environment node

import { isDeploymentRequestType, operationsTabForRequest } from "@/lib/ops/operations-kinds";
import { isMergeRequestType, readCategory, readRequestType, readSelectText } from "@/lib/ops/svc-options";
import {
  daCategoryTabForRequestType,
  requestTypeForDaTab,
} from "@/lib/ops/categories";
import { defaultTabForTeam, opsTabFromParam, opsTabToParam } from "@/lib/ops/request-tabs";

const select = (attributes: string, text: string) =>
  `<select ${attributes}>${text}<option id="0" label="Merge Request">Merge Request</option></select>`;

describe("readSelectText / readRequestType", () => {
  it("reads the selected Request Type even when attributes contain '>'", () => {
    const svc = `<form editByUser="RequestType,MergeType">${select(
      'help="&lt;p>Request Type&lt;/p> " id="RequestType" label="&lt;p>Request Type&lt;/p> " mandatory="true"',
      "Merge Request",
    )}${select('help="&lt;p>Merge Type&lt;/p>" id="MergeType"', "CVM")}</form>`;
    expect(readRequestType(svc)).toBe("Merge Request");
    expect(readSelectText(svc, "MergeType")).toBe("CVM");
  });

  it("ignores other selects and decodes entities", () => {
    const svc = `<form>${select('id="MergeType"', "CVM")}${select("id='RequestType'", " Report &amp; Recovery ")}</form>`;
    expect(readRequestType(svc)).toBe("Report & Recovery");
  });

  it.each(["", "not xml at all", "<form><select id=\"MergeType\">CVM</select></form>", "<form><select id=\"RequestType\""])(
    "returns an empty type for %j",
    (svc) => {
      expect(readRequestType(svc)).toBe("");
    },
  );
});

describe("readCategory", () => {
  it("reads the Data Analytics Category select", () => {
    const svc = `<form editByUser="Category,Dashboardname">${select(
      'id="Category" type="string" label="Category"',
      "New dashboard",
    )}${select('id="Neededupdate1"', "")}</form>`;
    expect(readCategory(svc)).toBe("New dashboard");
    expect(readRequestType(svc)).toBe("");
  });
});

describe("isMergeRequestType", () => {
  it("matches Merge Request without regard to case or spacing", () => {
    expect(isMergeRequestType("Merge Request")).toBe(true);
    expect(isMergeRequestType(" merge  request ")).toBe(true);
    expect(isMergeRequestType("Merge Requests")).toBe(false);
    expect(isMergeRequestType("Report Recovery")).toBe(false);
    expect(isMergeRequestType("")).toBe(false);
  });
});

describe("operations request kinds", () => {
  it("maps the service-desk request types onto deployments, issues, and adhoc", () => {
    expect(isDeploymentRequestType("New Tables Sync")).toBe(true);
    expect(isDeploymentRequestType("[CVM] View Deployment")).toBe(true);
    expect(isDeploymentRequestType("CVM View Deployment")).toBe(true);
    expect(isDeploymentRequestType("Model Recovery")).toBe(false);
    expect(isDeploymentRequestType("CVM Plan issue")).toBe(false);
    expect(operationsTabForRequest({ requestType: "Adhoc", isMergeRequest: false })).toBe("adhoc");
    expect(operationsTabForRequest({ requestType: "", isMergeRequest: true })).toBe("merge");
    expect(operationsTabForRequest({ requestType: "Stop Report", isMergeRequest: true })).toBe("issues");
  });
});

describe("DA category tabs", () => {
  it("maps known labels and blanks/unknown to Other", () => {
    expect(daCategoryTabForRequestType("New dashboard")).toBe("new-dashboard");
    expect(daCategoryTabForRequestType(" new  report ")).toBe("new-report");
    expect(daCategoryTabForRequestType("Adhoc report")).toBe("adhoc-report");
    expect(daCategoryTabForRequestType("")).toBe("other");
    expect(daCategoryTabForRequestType("Mystery")).toBe("other");
    expect(requestTypeForDaTab("new-dashboard")).toBe("New dashboard");
    expect(requestTypeForDaTab("other")).toBe("");
  });

  it("parses and writes tab URL params per team", () => {
    expect(opsTabFromParam(undefined, "operations")).toBe("merge");
    expect(opsTabFromParam("issues", "operations")).toBe("issues");
    expect(opsTabFromParam("adhoc", "operations")).toBe("adhoc");
    expect(opsTabFromParam("new-report", "operations")).toBe("merge");
    expect(opsTabFromParam(undefined, "data_quality")).toBe("investigate");
    expect(opsTabFromParam("ntra", "data_quality")).toBe("ntra");
    expect(opsTabToParam("investigate", "data_quality")).toBeNull();
    expect(opsTabToParam("quality-testing", "data_quality")).toBe("quality-testing");
    expect(opsTabFromParam(undefined, "data_analytics")).toBe("new-dashboard");
    expect(opsTabFromParam("adhoc-report", "data_analytics")).toBe("adhoc-report");
    expect(opsTabFromParam("issues", "data_analytics")).toBe("new-dashboard");
    expect(opsTabToParam("merge", "operations")).toBeNull();
    expect(opsTabToParam("issues", "operations")).toBe("issues");
    expect(opsTabToParam("new-dashboard", "data_analytics")).toBeNull();
    expect(opsTabToParam("other", "data_analytics")).toBe("other");
    expect(defaultTabForTeam("data_analytics")).toBe("new-dashboard");
  });
});
