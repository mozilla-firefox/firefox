/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const MUTATION_TEST_URL =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartformfill/test_smartformfill.html";

describe("Smart Form Fill mutations", () => {
  let browser;
  let initialFields;
  let initialFormId;
  const testContext = useSmartFormFillAutocompleteTest();

  beforeEach(async () => {
    browser = testContext.win.gBrowser.selectedBrowser;

    await promiseNavigateAndLoad(browser, MUTATION_TEST_URL);
    await waitForSidebarReady(testContext.win);

    const initialFormData = await waitForFocusedForm(
      browser,
      "#first-name",
      data => data.fields.length === 2,
      "Smart Form Fill should detect the initial form"
    );

    initialFormId = initialFormData.id;
    initialFields = getFieldsByName(initialFormData);
  });

  it("detects a field added to an existing form", async () => {
    await SpecialPowers.spawn(browser, [], () => {
      const form = content.document.querySelector("#profile-form");
      const label = content.document.createElement("label");
      label.htmlFor = "company";
      label.textContent = "Company";

      const input = content.document.createElement("input");
      input.id = "company";
      input.name = "company";
      input.autocomplete = "organization";

      form.append(label, input);
    });

    const formData = await waitForFocusedForm(
      browser,
      "#company",
      data => getFieldsByName(data).has("company"),
      "Smart Form Fill should detect a field added to an existing form"
    );
    const fields = getFieldsByName(formData);

    Assert.equal(
      formData.id,
      initialFormId,
      "The added field should join the existing form"
    );
    Assert.equal(
      fields.get("firstName").id,
      initialFields.get("firstName").id,
      "The first-name field ID should remain stable"
    );
    Assert.equal(
      fields.get("email").id,
      initialFields.get("email").id,
      "The email field ID should remain stable"
    );
    Assert.equal(
      fields.get("company").autocomplete,
      "organization",
      "The added field should be serialized"
    );
  });

  it("detects a field removed from an existing form", async () => {
    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector('label[for="first-name"]').remove();
      content.document.querySelector("#first-name").remove();
    });

    const formData = await waitForFocusedForm(
      browser,
      "#email",
      data => !getFieldsByName(data).has("firstName"),
      "Smart Form Fill should detect a removed field"
    );
    const fields = getFieldsByName(formData);

    Assert.equal(
      formData.id,
      initialFormId,
      "The existing form ID should remain stable"
    );
    Assert.equal(fields.size, 1, "The form should contain one field");
    Assert.equal(
      fields.get("email").id,
      initialFields.get("email").id,
      "The remaining email field ID should stay stable"
    );
  });

  it("answers for the focused field while the page keeps changing its fields", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const { document } = content;
      document.querySelector("#email").focus();
      const form = document.querySelector("#profile-form");
      await new Promise(resolve => {
        let changes = 0;
        content.changingFields = content.setInterval(() => {
          form.querySelector("#changing")?.remove();
          const input = document.createElement("input");
          input.id = "changing";
          form.append(input);
          if (++changes === 3) {
            resolve();
          }
        }, 100);
      });
    });
    onTestFinished(() =>
      SpecialPowers.spawn(browser, [], () => {
        content.clearInterval(content.changingFields);
      })
    );

    const formData = await getSmartFormFillActor(browser).sendQuery(
      "SmartFormFill:GetFocusedForm"
    );

    Assert.equal(
      formData.id,
      initialFormId,
      "The focused form is found although the page never settles"
    );
  });

  it("answers for the field focused when asked", async () => {
    await focusFieldAndQueueUpdate(browser);
    const answer = getSmartFormFillActor(browser).sendQuery(
      "SmartFormFill:GetFocusedForm"
    );
    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector("#first-name").focus();
    });

    Assert.equal(
      (await answer).focusedFieldId,
      initialFields.get("email").id,
      "Moving the focus while it waits doesn't change the field"
    );
  });

  it("answers for the field that replaces the focused one", async () => {
    await focusFieldAndQueueUpdate(browser);
    const answer = getSmartFormFillActor(browser).sendQuery(
      "SmartFormFill:GetFocusedForm"
    );
    await SpecialPowers.spawn(browser, [], () => {
      const email = content.document.querySelector("#email");
      const replacement = email.cloneNode();
      email.replaceWith(replacement);
      replacement.focus();
    });

    Assert.equal(
      (await answer)?.id,
      initialFormId,
      "The form is still found through its new field"
    );
  });

  it("forgets a field moved into an iframe", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const document = content.document;
      const iframe = document.createElement("iframe");
      iframe.id = "iframe-form-test";
      iframe.srcdoc = "<form></form>";
      const loaded = new Promise(resolve => {
        iframe.addEventListener("load", resolve, { once: true });
      });
      document.body.append(iframe);
      await loaded;

      const email = document.getElementById("email");
      iframe.contentDocument.querySelector("form").append(email);
      Assert.ok(email.isConnected, "The field stays connected in the iframe");
    });

    await waitForFocusedForm(
      browser,
      "#first-name",
      data => data.id === initialFormId && !getFieldsByName(data).has("email"),
      "The original group should drop the field moved into the iframe"
    );

    await SpecialPowers.spawn(browser, [], () => {
      const document = content.document;
      const iframe = document.getElementById("iframe-form-test");
      const email = iframe.contentDocument.getElementById("email");
      document.getElementById("profile-form").append(email);
    });

    const formData = await waitForFocusedForm(
      browser,
      "#email",
      data => data.id === initialFormId && getFieldsByName(data).has("email"),
      "The original group should register the returning field"
    );
    Assert.notEqual(
      getFieldsByName(formData).get("email").id,
      initialFields.get("email").id,
      "The returning field receives a new ID"
    );
  });

  it("removes an empty form before registering new fields", async () => {
    const actor = getSmartFormFillActor(browser);
    const removed = waitForFormFillMessage(
      actor,
      "SmartFormFill:FormUpdate",
      data =>
        Array.isArray(data) &&
        data.every(formData => formData.id !== initialFormId)
    );

    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector("#profile-form").replaceChildren();
    });

    await removed;

    await SpecialPowers.spawn(browser, [], () => {
      const form = content.document.querySelector("#profile-form");
      const label = content.document.createElement("label");
      label.htmlFor = "replacement";
      label.textContent = "Replacement";

      const input = content.document.createElement("input");
      input.id = "replacement";
      input.name = "replacement";

      form.append(label, input);
    });

    const formData = await waitForFocusedForm(
      browser,
      "#replacement",
      data => getFieldsByName(data).has("replacement"),
      "Smart Form Fill should register a field added to an emptied form"
    );
    const fields = getFieldsByName(formData);

    Assert.notEqual(
      formData.id,
      initialFormId,
      "The replacement field should belong to a newly registered form"
    );
    Assert.equal(
      fields.size,
      1,
      "The newly registered form should contain one field"
    );
    Assert.equal(
      fields.get("replacement").inputType,
      "text",
      "The replacement field should be serialized"
    );
  });

  it("detects a newly added form", async () => {
    await SpecialPowers.spawn(browser, [], () => {
      const form = content.document.createElement("form");
      form.id = "phone-form";

      const label = content.document.createElement("label");
      label.htmlFor = "phone";
      label.textContent = "Phone";

      const input = content.document.createElement("input");
      input.id = "phone";
      input.name = "phone";
      input.type = "tel";
      input.autocomplete = "tel";

      form.append(label, input);
      content.document.body.append(form);
    });

    const formData = await waitForFocusedForm(
      browser,
      "#phone",
      data => getFieldsByName(data).has("phone"),
      "Smart Form Fill should detect a dynamically added form"
    );
    const fields = getFieldsByName(formData);

    Assert.notEqual(
      formData.id,
      initialFormId,
      "The newly added form should receive a distinct form ID"
    );
    Assert.equal(fields.size, 1, "The new form should contain one field");
    Assert.equal(
      fields.get("phone").inputType,
      "tel",
      "The new form's field should be serialized"
    );
  });

  it("regroups existing inputs when a new form owner is added", async () => {
    await SpecialPowers.spawn(browser, [], () => {
      const form = content.document.getElementById("profile-form");
      for (const name of ["firstName", "email", "company", "city"]) {
        let input = form.querySelector(`input[name="${name}"]`);
        if (!input) {
          input = content.document.createElement("input");
          input.name = name;
          form.append(input);
        }
        input.setAttribute("form", "late-form-owner");
        Assert.equal(input.form, null, "The explicit form owner is absent");
      }
    });

    const before = await waitForFocusedForm(
      browser,
      "#email",
      data => data.fields.length === 4,
      "Smart Form Fill should initially group all four fields by their ancestor form"
    );
    Assert.equal(
      before.id,
      initialFormId,
      "The ancestor's form group is reused"
    );

    await SpecialPowers.spawn(browser, [], () => {
      const document = content.document;
      const email = document.getElementById("email");
      const wrapper = document.createElement("div");
      const owner = document.createElement("form");
      owner.id = "late-form-owner";
      wrapper.append(owner);
      document.body.append(wrapper);

      // Inserting a new form changes the input's owner without moving the input in the DOM.
      Assert.equal(
        email.form,
        owner,
        "The existing input has a new form owner"
      );
      Assert.equal(
        owner.elements.length,
        4,
        "The form owner has four controls"
      );
      Assert.equal(
        email.closest("form")?.id,
        "profile-form",
        "The original form is still the input's DOM ancestor"
      );
    });

    const after = await waitForFocusedForm(
      browser,
      "#email",
      data => data.id !== before.id && data.fields.length === 4,
      "Smart Form Fill should offer the four inputs in their new form group"
    );
    const fieldsAfter = getFieldsByName(after);
    for (const [name, field] of getFieldsByName(before)) {
      Assert.equal(fieldsAfter.get(name)?.id, field.id, `${name} keeps its ID`);
    }
  });

  it("regroups the input when its form attribute changes", async () => {
    await SpecialPowers.spawn(browser, [], () => {
      const document = content.document;
      const owner = document.createElement("form");
      owner.id = "explicit-owner";
      document.body.append(owner);
    });

    await SpecialPowers.spawn(browser, [], () => {
      const document = content.document;
      const email = document.getElementById("email");
      email.setAttribute("form", "explicit-owner");
      Assert.equal(
        email.form,
        document.getElementById("explicit-owner"),
        "Setting the form attribute associates the email input with the existing form"
      );
    });

    const after = await waitForFocusedForm(
      browser,
      "#email",
      data => data.id !== initialFormId && data.fields.length === 1,
      "Smart Form Fill should offer the input in its new form group"
    );
    Assert.equal(
      getFieldsByName(after).get("email")?.id,
      initialFields.get("email").id,
      "The email field keeps its ID"
    );
  });

  describe("when the form meets the minimum field requirement", () => {
    // Raise the minimum past what the form has, so it starts out unoffered.
    usePrefs([[MIN_FORM_FIELDS_PREF, 3]]);

    beforeEach(async () => {
      const actor = getSmartFormFillActor(browser);

      Assert.equal(
        await actor.sendQuery("SmartFormFill:GetFocusedForm"),
        null,
        "A form with fewer fields than the minimum should not be offered"
      );

      await SpecialPowers.spawn(browser, [], () => {
        const input = content.document.createElement("input");
        input.id = "company";
        input.name = "company";

        content.document.querySelector("#profile-form").append(input);
      });
    });

    it("offers a form", async () => {
      const formData = await waitForFocusedForm(
        browser,
        "#company",
        data => getFieldsByName(data).has("company"),
        "Smart Form Fill should offer the form once it has enough fields"
      );

      Assert.equal(
        formData.id,
        initialFormId,
        "Reaching the minimum should not change the form ID"
      );
    });
  });

  describe("when too few of the form's fields are visible", () => {
    let actor;

    // The form has exactly the minimum, so hiding one field takes it below.
    usePrefs([[MIN_FORM_FIELDS_PREF, 2]]);

    beforeEach(async () => {
      actor = getSmartFormFillActor(browser);

      Assert.equal(
        (await actor.sendQuery("SmartFormFill:GetFocusedForm"))?.id,
        initialFormId,
        "The form should be offered while both of its fields are visible"
      );

      await SpecialPowers.spawn(browser, [], () => {
        content.document.querySelector("#email").style.display = "none";
      });
    });

    it("stops offering the form", async () => {
      // Hiding a field with CSS reports no mutation, so this answer cannot be
      // one cached when the form was registered.
      Assert.equal(
        await actor.sendQuery("SmartFormFill:GetFocusedForm"),
        null,
        "Hiding a field should stop the form being offered"
      );
    });
  });

  it("detects fields after the document element is replaced", async () => {
    // Frameworks that hydrate the whole document, such as Remix, replace
    // documentElement when hydration mismatches, which detaches every field
    // the initial detection found.
    await SpecialPowers.spawn(browser, [], () => {
      const doc = content.document;
      doc.replaceChild(
        doc.documentElement.cloneNode(true),
        doc.documentElement
      );
    });

    const formData = await waitForFocusedForm(
      browser,
      "#first-name",
      data => getFieldsByName(data).has("firstName"),
      "Smart Form Fill should detect fields in a replaced document element"
    );
    const fields = getFieldsByName(formData);

    Assert.notEqual(
      formData.id,
      initialFormId,
      "The replacement fields should belong to a newly registered form"
    );
    Assert.deepEqual(
      [...fields.keys()],
      ["firstName", "email"],
      "Both replacement fields should be serialized"
    );
  });

  it("detects rapidly added fields", async () => {
    const addedFieldNames = ["rapidFirst", "rapidSecond", "rapidThird"];

    await SpecialPowers.spawn(browser, [addedFieldNames], async names => {
      const form = content.document.querySelector("#profile-form");

      for (const name of names) {
        const label = content.document.createElement("label");
        label.htmlFor = name;
        label.textContent = name;

        const input = content.document.createElement("input");
        input.id = name;
        input.name = name;

        // Each field reaches the page's mutation observers in its own batch.
        const delivered = ContentTaskUtils.waitForMutationCondition(form, {
          childList: true,
        });
        form.append(label, input);
        await delivered;
      }
    });

    const formData = await waitForFocusedForm(
      browser,
      "#rapidThird",
      data => {
        const fields = getFieldsByName(data);
        return addedFieldNames.every(name => fields.has(name));
      },
      "Smart Form Fill should detect all rapidly added fields"
    );
    const fields = getFieldsByName(formData);

    Assert.equal(
      formData.id,
      initialFormId,
      "The rapidly added fields should join the existing form"
    );
    Assert.ok(
      addedFieldNames.every(name => fields.has(name)),
      "Every rapidly added field should be serialized"
    );
  });
});

/**
 * Focuses the email field and adds another one, which queues a form update.
 *
 * @param {MozBrowser} browser - Browser showing the test form.
 */
async function focusFieldAndQueueUpdate(browser) {
  await SpecialPowers.spawn(browser, [], () => {
    const { document } = content;
    document.querySelector("#email").focus();
    document
      .querySelector("#profile-form")
      .append(document.createElement("input"));
  });
}
