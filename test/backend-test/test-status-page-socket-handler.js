const { describe, test, mock, before, after } = require("node:test");
const assert = require("node:assert");
const { R } = require("redbean-node");
const StatusPage = require("../../server/model/status_page");
const { UptimeKumaServer } = require("../../server/uptime-kuma-server");
const { statusPageSocketHandler } = require("../../server/socket-handlers/status-page-socket-handler");

describe("StatusPageSocketHandler", () => {
    let statusPageMock;
    let storedBeans;
    let callbackResult;

    const defaultConfig = {
        slug: "my-page",
        title: "My Page",
        description: "Description",
        logo: "",
        autoRefreshInterval: 300,
        theme: "auto",
        showTags: false,
        footerText: "",
        customCSS: "",
        showPoweredBy: true,
        rssTitle: "",
        showOnlyLastHeartbeat: false,
        showCertificateExpiry: false,
        analyticsId: "",
        analyticsType: null,
        domainNameList: [],
    };

    before(() => {
        // Avoid the entry-page rewrite path so Settings.set is not reached
        UptimeKumaServer.getInstance().entryPage = "";
    });

    after(() => {
        mock.restoreAll();
    });

    /**
     * Invoke the saveStatusPage socket handler with the given public group list
     * @param {object[]} publicGroupList Public group list payload
     * @returns {Promise<object>} The callback result
     */
    async function invokeSaveStatusPage(publicGroupList) {
        storedBeans = [];
        callbackResult = null;

        statusPageMock = {
            id: 1,
            slug: "my-page",
            updateDomainNameList: async () => {},
        };

        mock.method(R, "findOne", async (type) => {
            if (type === "status_page") {
                return statusPageMock;
            }
            return null;
        });

        mock.method(R, "store", async (bean) => {
            storedBeans.push(bean);
            return bean;
        });

        mock.method(R, "exec", async () => {});

        mock.method(StatusPage, "loadDomainMappingList", async () => {});

        const socket = {
            userID: 1,
            on: (eventName, handler) => {
                socket[eventName] = handler;
            },
        };

        statusPageSocketHandler(socket);

        await socket["saveStatusPage"](
            defaultConfig.slug,
            defaultConfig,
            "https://example.com/logo.png",
            publicGroupList,
            (result) => {
                callbackResult = result;
            }
        );

        return callbackResult;
    }

    test("saveStatusPage() stores send_url=false when a monitor has no sendUrl", async () => {
        const result = await invokeSaveStatusPage([
            {
                name: "Group 1",
                monitorList: [
                    {
                        id: 11,
                        sendUrl: true,
                    },
                    {
                        // Clients that predate the sendUrl feature omit it
                        id: 12,
                    },
                    {
                        // Explicit null must also fall back to false
                        id: 13,
                        sendUrl: null,
                    },
                ],
            },
        ]);

        assert.strictEqual(result.ok, true);

        const monitorGroupBeans = storedBeans.filter((bean) => bean.getType?.() === "monitor_group");
        assert.strictEqual(monitorGroupBeans.length, 3);

        const sendUrlValues = monitorGroupBeans.map((bean) => bean.send_url);
        assert.deepStrictEqual(sendUrlValues, [true, false, false]);
    });
});
