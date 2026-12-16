/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";
/* global PropTypes React ReactDOM */

/**
 * Shorthand for creating elements (to avoid using a JSX preprocessor)
 */
const r = React.createElement;

/**
 * Dispatches a page event to the privileged frame script for this tab.
 *
 * @param {string} action
 * @param {object} data
 */
function sendPageEvent(action, data) {
  const event = new CustomEvent("ShieldPageEvent", {
    bubbles: true,
    detail: { action, data },
  });
  document.dispatchEvent(event);
}

function readOptinParams() {
  let { searchParams } = new URL(location);
  return {
    slug: searchParams.get("optin_slug"),
    branch: searchParams.get("optin_branch"),
    collection: searchParams.get("optin_collection"),
    applyTargeting: !!searchParams.get("apply_targeting"),
  };
}

/**
 * Populates the static info-box elements in the HTML shell with dynamic
 * content, and wires up the Update Preferences button. Called once all
 * remote values have been received.
 */
function initInfoBox({ translations, learnMoreHref, studiesEnabled }) {
  document.title = translations.pageTitle;

  document.getElementById("shield-studies-status-text").textContent =
    studiesEnabled ? translations.enabledList : translations.disabledList;

  const learnMoreLink = document.getElementById("shield-studies-learn-more");
  learnMoreLink.href = learnMoreHref;
  learnMoreLink.textContent = translations.learnMore;

  document.getElementById(
    "shield-studies-update-preferences-label"
  ).textContent = navigator.platform.includes("Win")
    ? translations.updateButtonWin
    : translations.updateButtonUnix;

  document
    .getElementById("shield-studies-update-preferences")
    .addEventListener("click", () =>
      sendPageEvent("NavigateToDataPreferences")
    );
}

/**
 * Manages the opt-in message box. Listens for the OptInMessage remote value
 * and renders OptInBox when applicable.
 */
class OptInBoxContainer extends React.Component {
  constructor(props) {
    super(props);
    this.state = { optInMessage: null };
  }

  componentWillMount() {
    const optinParams = readOptinParams();
    if (optinParams.branch && optinParams.slug) {
      document.addEventListener("ReceiveRemoteValue:OptInMessage", this);
      sendPageEvent("ExperimentOptIn", optinParams);
    }
  }

  componentWillUnmount() {
    document.removeEventListener("ReceiveRemoteValue:OptInMessage", this);
  }

  handleEvent({ detail: value }) {
    this.setState({ optInMessage: value });
    document.removeEventListener("ReceiveRemoteValue:OptInMessage", this);
  }

  render() {
    const { optInMessage } = this.state;
    return optInMessage ? r(OptInBox, optInMessage) : null;
  }
}

/**
 * Opt-in message box, rendered by OptInBoxContainer.
 */
function OptInBox({ error, message }) {
  return r(
    "div",
    { className: "opt-in-box" + (error ? " opt-in-error" : "") },
    message
  );
}

/**
 * Manages the study list. Listens for all the related remote values and,
 * once they are received, calls initInfoBox() and renders StudyList.
 */
class StudyListContainer extends React.Component {
  constructor(props) {
    super(props);

    this.remoteValueNameMap = {
      MessagingSystemList: "experiments",
      ShieldLearnMoreHref: "learnMoreHref",
      StudiesEnabled: "studiesEnabled",
      ShieldTranslations: "translations",
    };

    this.state = {};
    for (const stateName of Object.values(this.remoteValueNameMap)) {
      this.state[stateName] = null;
    }
  }

  componentWillMount() {
    for (const remoteName of Object.keys(this.remoteValueNameMap)) {
      document.addEventListener(`ReceiveRemoteValue:${remoteName}`, this);
      sendPageEvent(`GetRemoteValue:${remoteName}`);
    }
  }

  componentWillUnmount() {
    for (const remoteName of Object.keys(this.remoteValueNameMap)) {
      document.removeEventListener(`ReceiveRemoteValue:${remoteName}`, this);
    }
  }

  /** Event handle to receive remote values from documentAddEventListener */
  handleEvent({ type, detail: value }) {
    const prefix = "ReceiveRemoteValue:";
    const name = type.substring(prefix.length);
    this.setState({ [this.remoteValueNameMap[name]]: value });
  }

  render() {
    const {
      translations,
      learnMoreHref,
      studiesEnabled,
      experiments,
    } = this.state;

    // Wait for all values to be loaded before rendering. Some of the values may
    // be falsey, so an explicit null check is needed.
    if (Object.values(this.state).some(v => v === null)) {
      return null;
    }

    if (!this._infoBoxInitialized) {
      this._infoBoxInitialized = true;
      initInfoBox({ translations, learnMoreHref, studiesEnabled });
    }

    return r(StudyList, {
      translations,
      experiments,
    });
  }
}

/**
 * Shows a list of studies, with an option to end in-progress ones.
 */
class StudyList extends React.Component {
  render() {
    const { translations, experiments } = this.props;

    if (!experiments.length) {
      return r("p", { className: "study-list-info" }, translations.noStudies);
    }

    const activeStudies = [];
    const inactiveStudies = [];

    // Since we are modifying the study objects, it is polite to make copies
    for (const study of experiments) {
      const clonedStudy = Object.assign({}, study, {
        sortDate: new Date(study.lastSeen),
      });
      if (!study.active) {
        inactiveStudies.push(clonedStudy);
      } else {
        activeStudies.push(clonedStudy);
      }
    }

    activeStudies.sort((a, b) => b.sortDate - a.sortDate);
    inactiveStudies.sort((a, b) => b.sortDate - a.sortDate);
    return r(
      "div",
      {},
      r("h2", {}, translations.activeStudiesList),
      r(
        "ul",
        { className: "study-list active-study-list" },
        activeStudies.map(study =>
          r(MessagingSystemListItem, {
            key: study.slug,
            study,
            translations,
          })
        )
      ),
      r("h2", {}, translations.completedStudiesList),
      r(
        "ul",
        { className: "study-list inactive-study-list" },
        inactiveStudies.map(study =>
          r(MessagingSystemListItem, {
            key: study.slug,
            study,
            translations,
          })
        )
      )
    );
  }
}
StudyList.propTypes = {
  translations: PropTypes.object.isRequired,
};

class MessagingSystemListItem extends React.Component {
  constructor(props) {
    super(props);
    this.handleClickRemove = this.handleClickRemove.bind(this);
  }

  handleClickRemove() {
    sendPageEvent("RemoveMessagingSystemExperiment", {
      slug: this.props.study.slug,
    });
  }

  render() {
    const { study, translations } = this.props;
    const userFacingName = study.userFacingName || study.slug;
    const userFacingDescription =
      study.userFacingDescription || "Nimbus experiment.";
    return r(
      "li",
      {
        className: `study nimbus${study.active ? "" : " disabled"}`,
        "data-study-slug": study.slug, // used to identify this row in tests
      },
      r("div", { className: "study-icon" }, userFacingName.slice(0, 1)),
      r(
        "div",
        { className: "study-details" },
        r(
          "div",
          { className: "study-header" },
          r("span", { className: "study-name" }, userFacingName),
          r("span", {}, "\u2022"), // &bullet;
          !study.isRollout && [
            r("span", { className: "study-branch-slug" }, study.branch.slug),
            r("span", {}, "\u2022"), // &bullet;
          ],
          r(
            "span",
            { className: "study-status" },
            study.active
              ? translations.activeStatus
              : translations.completeStatus
          )
        ),
        r("div", { className: "study-description" }, userFacingDescription)
      ),
      r(
        "div",
        { className: "study-actions" },
        study.active &&
          r(
            "button",
            { className: "remove-button", onClick: this.handleClickRemove },
            r("div", { className: "button-box" }, translations.removeButton)
          )
      )
    );
  }
}

ReactDOM.render(
  r(
    React.Fragment,
    {},
    r(OptInBoxContainer),
    r(StudyListContainer),
  ),
  document.getElementById("app")
);
