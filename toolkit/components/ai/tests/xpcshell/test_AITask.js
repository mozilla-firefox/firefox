/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AITask } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AITask.sys.mjs"
);
const { AIStorage } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AIStorage.sys.mjs"
);

add_setup(function () {
  do_get_profile();
});

add_task(function test_principal_origin_is_the_task_id() {
  const id = AITask.generateUUID();

  const task = new AITask(id);

  Assert.ok(task.principal.isContentPrincipal, "It is a content principal");
  Assert.equal(task.principal.origin, `ai://${id}`, "Its origin is ai://<id>");
});

add_task(function test_same_id_gives_equal_principals() {
  const id = AITask.generateUUID();

  const first = new AITask(id);
  const second = new AITask(id);

  Assert.ok(
    first.principal.equals(second.principal),
    "A task recreated from its id has the same principal"
  );
});

add_task(function test_different_ids_give_different_principals() {
  const first = new AITask(AITask.generateUUID());
  const second = new AITask(AITask.generateUUID());

  Assert.notEqual(first.id, second.id, "Each task gets its own id");
  Assert.ok(
    !first.principal.equals(second.principal),
    "Different tasks have different principals"
  );
});

add_task(function test_invalid_ids_are_rejected() {
  for (const id of [
    undefined,
    null,
    42,
    "",
    "abc",
    "abc/1",
    "abc?x",
    "abc#x",
    "user@abc",
    "abc:80",
    `${AITask.generateUUID()}/x`,
    AITask.generateUUID().toUpperCase(),
  ]) {
    Assert.throws(
      () => new AITask(id),
      /Invalid AITask id/,
      `${id} is rejected`
    );
  }
});

add_task(async function test_deleteAll_clears_only_its_origin() {
  const task = new AITask(AITask.generateUUID());
  const other = new AITask(AITask.generateUUID());
  for (const t of [task, other]) {
    await AIStorage.put(t.id, "/notes.txt", "notes", "text/plain");
    Services.perms.addFromPrincipal(
      t.principal,
      "ai-test",
      Services.perms.ALLOW_ACTION
    );
  }

  await task.deleteAll();

  Assert.ok(
    !(await AIStorage.has(task.id, "/notes.txt")),
    "The task content is deleted"
  );
  Assert.equal(
    Services.perms.testExactPermissionFromPrincipal(task.principal, "ai-test"),
    Services.perms.UNKNOWN_ACTION,
    "The task permissions are deleted"
  );
  Assert.ok(
    await AIStorage.has(other.id, "/notes.txt"),
    "Other tasks keep their content"
  );
  Assert.equal(
    Services.perms.testExactPermissionFromPrincipal(other.principal, "ai-test"),
    Services.perms.ALLOW_ACTION,
    "Other tasks keep their permissions"
  );
});
