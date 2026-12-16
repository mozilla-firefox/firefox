/*! THIS FILE IS AUTO-GENERATED: webpack.base.config.js */
/******/ (() => { // webpackBootstrap
/******/ 	var __webpack_modules__ = ([
/* 0 */,
/* 1 */
/***/ ((module) => {

(function(f){if(true){module.exports=f()}else { var g; }})(function(){var define,module,exports;return (function(){function r(e,n,t){function o(i,f){if(!n[i]){if(!e[i]){var c=undefined;if(!f&&c)return require(i,!0);if(u)return u(i,!0);var a=new Error("Cannot find module '"+i+"'");throw a.code="MODULE_NOT_FOUND",a}var p=n[i]={exports:{}};e[i][0].call(p.exports,function(r){var n=e[i][1][r];return o(n||r)},p,p.exports,r,e,n,t)}return n[i].exports}for(var u=undefined,i=0;i<t.length;i++)o(t[i]);return o}return r})()({1:[function(require,module,exports){
/**
 * Copyright (c) 2013-present, Facebook, Inc.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

var printWarning = function() {};

if (true) {
  var ReactPropTypesSecret = require('./lib/ReactPropTypesSecret');
  var loggedTypeFailures = {};
  var has = require('./lib/has');

  printWarning = function(text) {
    var message = 'Warning: ' + text;
    if (typeof console !== 'undefined') {
      console.error(message);
    }
    try {
      // --- Welcome to debugging React ---
      // This error was thrown as a convenience so that you can use this stack
      // to find the callsite that caused this warning to fire.
      throw new Error(message);
    } catch (x) { /**/ }
  };
}

/**
 * Assert that the values match with the type specs.
 * Error messages are memorized and will only be shown once.
 *
 * @param {object} typeSpecs Map of name to a ReactPropType
 * @param {object} values Runtime values that need to be type-checked
 * @param {string} location e.g. "prop", "context", "child context"
 * @param {string} componentName Name of the component for error messages.
 * @param {?Function} getStack Returns the component stack.
 * @private
 */
function checkPropTypes(typeSpecs, values, location, componentName, getStack) {
  if (true) {
    for (var typeSpecName in typeSpecs) {
      if (has(typeSpecs, typeSpecName)) {
        var error;
        // Prop type validation may throw. In case they do, we don't want to
        // fail the render phase where it didn't fail before. So we log it.
        // After these have been cleaned up, we'll let them throw.
        try {
          // This is intentionally an invariant that gets caught. It's the same
          // behavior as without this statement except with a better message.
          if (typeof typeSpecs[typeSpecName] !== 'function') {
            var err = Error(
              (componentName || 'React class') + ': ' + location + ' type `' + typeSpecName + '` is invalid; ' +
              'it must be a function, usually from the `prop-types` package, but received `' + typeof typeSpecs[typeSpecName] + '`.' +
              'This often happens because of typos such as `PropTypes.function` instead of `PropTypes.func`.'
            );
            err.name = 'Invariant Violation';
            throw err;
          }
          error = typeSpecs[typeSpecName](values, typeSpecName, componentName, location, null, ReactPropTypesSecret);
        } catch (ex) {
          error = ex;
        }
        if (error && !(error instanceof Error)) {
          printWarning(
            (componentName || 'React class') + ': type specification of ' +
            location + ' `' + typeSpecName + '` is invalid; the type checker ' +
            'function must return `null` or an `Error` but returned a ' + typeof error + '. ' +
            'You may have forgotten to pass an argument to the type checker ' +
            'creator (arrayOf, instanceOf, objectOf, oneOf, oneOfType, and ' +
            'shape all require an argument).'
          );
        }
        if (error instanceof Error && !(error.message in loggedTypeFailures)) {
          // Only monitor this failure once because there tends to be a lot of the
          // same error.
          loggedTypeFailures[error.message] = true;

          var stack = getStack ? getStack() : '';

          printWarning(
            'Failed ' + location + ' type: ' + error.message + (stack != null ? stack : '')
          );
        }
      }
    }
  }
}

/**
 * Resets warning cache when testing.
 *
 * @private
 */
checkPropTypes.resetWarningCache = function() {
  if (true) {
    loggedTypeFailures = {};
  }
}

module.exports = checkPropTypes;

},{"./lib/ReactPropTypesSecret":5,"./lib/has":6}],2:[function(require,module,exports){
/**
 * Copyright (c) 2013-present, Facebook, Inc.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

var ReactPropTypesSecret = require('./lib/ReactPropTypesSecret');

function emptyFunction() {}
function emptyFunctionWithReset() {}
emptyFunctionWithReset.resetWarningCache = emptyFunction;

module.exports = function() {
  function shim(props, propName, componentName, location, propFullName, secret) {
    if (secret === ReactPropTypesSecret) {
      // It is still safe when called from React.
      return;
    }
    var err = new Error(
      'Calling PropTypes validators directly is not supported by the `prop-types` package. ' +
      'Use PropTypes.checkPropTypes() to call them. ' +
      'Read more at http://fb.me/use-check-prop-types'
    );
    err.name = 'Invariant Violation';
    throw err;
  };
  shim.isRequired = shim;
  function getShim() {
    return shim;
  };
  // Important!
  // Keep this list in sync with production version in `./factoryWithTypeCheckers.js`.
  var ReactPropTypes = {
    array: shim,
    bigint: shim,
    bool: shim,
    func: shim,
    number: shim,
    object: shim,
    string: shim,
    symbol: shim,

    any: shim,
    arrayOf: getShim,
    element: shim,
    elementType: shim,
    instanceOf: getShim,
    node: shim,
    objectOf: getShim,
    oneOf: getShim,
    oneOfType: getShim,
    shape: getShim,
    exact: getShim,

    checkPropTypes: emptyFunctionWithReset,
    resetWarningCache: emptyFunction
  };

  ReactPropTypes.PropTypes = ReactPropTypes;

  return ReactPropTypes;
};

},{"./lib/ReactPropTypesSecret":5}],3:[function(require,module,exports){
/**
 * Copyright (c) 2013-present, Facebook, Inc.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

var ReactIs = require('react-is');
var assign = require('object-assign');

var ReactPropTypesSecret = require('./lib/ReactPropTypesSecret');
var has = require('./lib/has');
var checkPropTypes = require('./checkPropTypes');

var printWarning = function() {};

if (true) {
  printWarning = function(text) {
    var message = 'Warning: ' + text;
    if (typeof console !== 'undefined') {
      console.error(message);
    }
    try {
      // --- Welcome to debugging React ---
      // This error was thrown as a convenience so that you can use this stack
      // to find the callsite that caused this warning to fire.
      throw new Error(message);
    } catch (x) {}
  };
}

function emptyFunctionThatReturnsNull() {
  return null;
}

module.exports = function(isValidElement, throwOnDirectAccess) {
  /* global Symbol */
  var ITERATOR_SYMBOL = typeof Symbol === 'function' && Symbol.iterator;
  var FAUX_ITERATOR_SYMBOL = '@@iterator'; // Before Symbol spec.

  /**
   * Returns the iterator method function contained on the iterable object.
   *
   * Be sure to invoke the function with the iterable as context:
   *
   *     var iteratorFn = getIteratorFn(myIterable);
   *     if (iteratorFn) {
   *       var iterator = iteratorFn.call(myIterable);
   *       ...
   *     }
   *
   * @param {?object} maybeIterable
   * @return {?function}
   */
  function getIteratorFn(maybeIterable) {
    var iteratorFn = maybeIterable && (ITERATOR_SYMBOL && maybeIterable[ITERATOR_SYMBOL] || maybeIterable[FAUX_ITERATOR_SYMBOL]);
    if (typeof iteratorFn === 'function') {
      return iteratorFn;
    }
  }

  /**
   * Collection of methods that allow declaration and validation of props that are
   * supplied to React components. Example usage:
   *
   *   var Props = require('ReactPropTypes');
   *   var MyArticle = React.createClass({
   *     propTypes: {
   *       // An optional string prop named "description".
   *       description: Props.string,
   *
   *       // A required enum prop named "category".
   *       category: Props.oneOf(['News','Photos']).isRequired,
   *
   *       // A prop named "dialog" that requires an instance of Dialog.
   *       dialog: Props.instanceOf(Dialog).isRequired
   *     },
   *     render: function() { ... }
   *   });
   *
   * A more formal specification of how these methods are used:
   *
   *   type := array|bool|func|object|number|string|oneOf([...])|instanceOf(...)
   *   decl := ReactPropTypes.{type}(.isRequired)?
   *
   * Each and every declaration produces a function with the same signature. This
   * allows the creation of custom validation functions. For example:
   *
   *  var MyLink = React.createClass({
   *    propTypes: {
   *      // An optional string or URI prop named "href".
   *      href: function(props, propName, componentName) {
   *        var propValue = props[propName];
   *        if (propValue != null && typeof propValue !== 'string' &&
   *            !(propValue instanceof URI)) {
   *          return new Error(
   *            'Expected a string or an URI for ' + propName + ' in ' +
   *            componentName
   *          );
   *        }
   *      }
   *    },
   *    render: function() {...}
   *  });
   *
   * @internal
   */

  var ANONYMOUS = '<<anonymous>>';

  // Important!
  // Keep this list in sync with production version in `./factoryWithThrowingShims.js`.
  var ReactPropTypes = {
    array: createPrimitiveTypeChecker('array'),
    bigint: createPrimitiveTypeChecker('bigint'),
    bool: createPrimitiveTypeChecker('boolean'),
    func: createPrimitiveTypeChecker('function'),
    number: createPrimitiveTypeChecker('number'),
    object: createPrimitiveTypeChecker('object'),
    string: createPrimitiveTypeChecker('string'),
    symbol: createPrimitiveTypeChecker('symbol'),

    any: createAnyTypeChecker(),
    arrayOf: createArrayOfTypeChecker,
    element: createElementTypeChecker(),
    elementType: createElementTypeTypeChecker(),
    instanceOf: createInstanceTypeChecker,
    node: createNodeChecker(),
    objectOf: createObjectOfTypeChecker,
    oneOf: createEnumTypeChecker,
    oneOfType: createUnionTypeChecker,
    shape: createShapeTypeChecker,
    exact: createStrictShapeTypeChecker,
  };

  /**
   * inlined Object.is polyfill to avoid requiring consumers ship their own
   * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/is
   */
  /*eslint-disable no-self-compare*/
  function is(x, y) {
    // SameValue algorithm
    if (x === y) {
      // Steps 1-5, 7-10
      // Steps 6.b-6.e: +0 != -0
      return x !== 0 || 1 / x === 1 / y;
    } else {
      // Step 6.a: NaN == NaN
      return x !== x && y !== y;
    }
  }
  /*eslint-enable no-self-compare*/

  /**
   * We use an Error-like object for backward compatibility as people may call
   * PropTypes directly and inspect their output. However, we don't use real
   * Errors anymore. We don't inspect their stack anyway, and creating them
   * is prohibitively expensive if they are created too often, such as what
   * happens in oneOfType() for any type before the one that matched.
   */
  function PropTypeError(message, data) {
    this.message = message;
    this.data = data && typeof data === 'object' ? data: {};
    this.stack = '';
  }
  // Make `instanceof Error` still work for returned errors.
  PropTypeError.prototype = Error.prototype;

  function createChainableTypeChecker(validate) {
    if (true) {
      var manualPropTypeCallCache = {};
      var manualPropTypeWarningCount = 0;
    }
    function checkType(isRequired, props, propName, componentName, location, propFullName, secret) {
      componentName = componentName || ANONYMOUS;
      propFullName = propFullName || propName;

      if (secret !== ReactPropTypesSecret) {
        if (throwOnDirectAccess) {
          // New behavior only for users of `prop-types` package
          var err = new Error(
            'Calling PropTypes validators directly is not supported by the `prop-types` package. ' +
            'Use `PropTypes.checkPropTypes()` to call them. ' +
            'Read more at http://fb.me/use-check-prop-types'
          );
          err.name = 'Invariant Violation';
          throw err;
        } else if ( true && typeof console !== 'undefined') {
          // Old behavior for people using React.PropTypes
          var cacheKey = componentName + ':' + propName;
          if (
            !manualPropTypeCallCache[cacheKey] &&
            // Avoid spamming the console because they are often not actionable except for lib authors
            manualPropTypeWarningCount < 3
          ) {
            printWarning(
              'You are manually calling a React.PropTypes validation ' +
              'function for the `' + propFullName + '` prop on `' + componentName + '`. This is deprecated ' +
              'and will throw in the standalone `prop-types` package. ' +
              'You may be seeing this warning due to a third-party PropTypes ' +
              'library. See https://fb.me/react-warning-dont-call-proptypes ' + 'for details.'
            );
            manualPropTypeCallCache[cacheKey] = true;
            manualPropTypeWarningCount++;
          }
        }
      }
      if (props[propName] == null) {
        if (isRequired) {
          if (props[propName] === null) {
            return new PropTypeError('The ' + location + ' `' + propFullName + '` is marked as required ' + ('in `' + componentName + '`, but its value is `null`.'));
          }
          return new PropTypeError('The ' + location + ' `' + propFullName + '` is marked as required in ' + ('`' + componentName + '`, but its value is `undefined`.'));
        }
        return null;
      } else {
        return validate(props, propName, componentName, location, propFullName);
      }
    }

    var chainedCheckType = checkType.bind(null, false);
    chainedCheckType.isRequired = checkType.bind(null, true);

    return chainedCheckType;
  }

  function createPrimitiveTypeChecker(expectedType) {
    function validate(props, propName, componentName, location, propFullName, secret) {
      var propValue = props[propName];
      var propType = getPropType(propValue);
      if (propType !== expectedType) {
        // `propValue` being instance of, say, date/regexp, pass the 'object'
        // check, but we can offer a more precise error message here rather than
        // 'of type `object`'.
        var preciseType = getPreciseType(propValue);

        return new PropTypeError(
          'Invalid ' + location + ' `' + propFullName + '` of type ' + ('`' + preciseType + '` supplied to `' + componentName + '`, expected ') + ('`' + expectedType + '`.'),
          {expectedType: expectedType}
        );
      }
      return null;
    }
    return createChainableTypeChecker(validate);
  }

  function createAnyTypeChecker() {
    return createChainableTypeChecker(emptyFunctionThatReturnsNull);
  }

  function createArrayOfTypeChecker(typeChecker) {
    function validate(props, propName, componentName, location, propFullName) {
      if (typeof typeChecker !== 'function') {
        return new PropTypeError('Property `' + propFullName + '` of component `' + componentName + '` has invalid PropType notation inside arrayOf.');
      }
      var propValue = props[propName];
      if (!Array.isArray(propValue)) {
        var propType = getPropType(propValue);
        return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` of type ' + ('`' + propType + '` supplied to `' + componentName + '`, expected an array.'));
      }
      for (var i = 0; i < propValue.length; i++) {
        var error = typeChecker(propValue, i, componentName, location, propFullName + '[' + i + ']', ReactPropTypesSecret);
        if (error instanceof Error) {
          return error;
        }
      }
      return null;
    }
    return createChainableTypeChecker(validate);
  }

  function createElementTypeChecker() {
    function validate(props, propName, componentName, location, propFullName) {
      var propValue = props[propName];
      if (!isValidElement(propValue)) {
        var propType = getPropType(propValue);
        return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` of type ' + ('`' + propType + '` supplied to `' + componentName + '`, expected a single ReactElement.'));
      }
      return null;
    }
    return createChainableTypeChecker(validate);
  }

  function createElementTypeTypeChecker() {
    function validate(props, propName, componentName, location, propFullName) {
      var propValue = props[propName];
      if (!ReactIs.isValidElementType(propValue)) {
        var propType = getPropType(propValue);
        return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` of type ' + ('`' + propType + '` supplied to `' + componentName + '`, expected a single ReactElement type.'));
      }
      return null;
    }
    return createChainableTypeChecker(validate);
  }

  function createInstanceTypeChecker(expectedClass) {
    function validate(props, propName, componentName, location, propFullName) {
      if (!(props[propName] instanceof expectedClass)) {
        var expectedClassName = expectedClass.name || ANONYMOUS;
        var actualClassName = getClassName(props[propName]);
        return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` of type ' + ('`' + actualClassName + '` supplied to `' + componentName + '`, expected ') + ('instance of `' + expectedClassName + '`.'));
      }
      return null;
    }
    return createChainableTypeChecker(validate);
  }

  function createEnumTypeChecker(expectedValues) {
    if (!Array.isArray(expectedValues)) {
      if (true) {
        if (arguments.length > 1) {
          printWarning(
            'Invalid arguments supplied to oneOf, expected an array, got ' + arguments.length + ' arguments. ' +
            'A common mistake is to write oneOf(x, y, z) instead of oneOf([x, y, z]).'
          );
        } else {
          printWarning('Invalid argument supplied to oneOf, expected an array.');
        }
      }
      return emptyFunctionThatReturnsNull;
    }

    function validate(props, propName, componentName, location, propFullName) {
      var propValue = props[propName];
      for (var i = 0; i < expectedValues.length; i++) {
        if (is(propValue, expectedValues[i])) {
          return null;
        }
      }

      var valuesString = JSON.stringify(expectedValues, function replacer(key, value) {
        var type = getPreciseType(value);
        if (type === 'symbol') {
          return String(value);
        }
        return value;
      });
      return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` of value `' + String(propValue) + '` ' + ('supplied to `' + componentName + '`, expected one of ' + valuesString + '.'));
    }
    return createChainableTypeChecker(validate);
  }

  function createObjectOfTypeChecker(typeChecker) {
    function validate(props, propName, componentName, location, propFullName) {
      if (typeof typeChecker !== 'function') {
        return new PropTypeError('Property `' + propFullName + '` of component `' + componentName + '` has invalid PropType notation inside objectOf.');
      }
      var propValue = props[propName];
      var propType = getPropType(propValue);
      if (propType !== 'object') {
        return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` of type ' + ('`' + propType + '` supplied to `' + componentName + '`, expected an object.'));
      }
      for (var key in propValue) {
        if (has(propValue, key)) {
          var error = typeChecker(propValue, key, componentName, location, propFullName + '.' + key, ReactPropTypesSecret);
          if (error instanceof Error) {
            return error;
          }
        }
      }
      return null;
    }
    return createChainableTypeChecker(validate);
  }

  function createUnionTypeChecker(arrayOfTypeCheckers) {
    if (!Array.isArray(arrayOfTypeCheckers)) {
       true ? printWarning('Invalid argument supplied to oneOfType, expected an instance of array.') : 0;
      return emptyFunctionThatReturnsNull;
    }

    for (var i = 0; i < arrayOfTypeCheckers.length; i++) {
      var checker = arrayOfTypeCheckers[i];
      if (typeof checker !== 'function') {
        printWarning(
          'Invalid argument supplied to oneOfType. Expected an array of check functions, but ' +
          'received ' + getPostfixForTypeWarning(checker) + ' at index ' + i + '.'
        );
        return emptyFunctionThatReturnsNull;
      }
    }

    function validate(props, propName, componentName, location, propFullName) {
      var expectedTypes = [];
      for (var i = 0; i < arrayOfTypeCheckers.length; i++) {
        var checker = arrayOfTypeCheckers[i];
        var checkerResult = checker(props, propName, componentName, location, propFullName, ReactPropTypesSecret);
        if (checkerResult == null) {
          return null;
        }
        if (checkerResult.data.hasOwnProperty('expectedType')) {
          expectedTypes.push(checkerResult.data.expectedType);
        }
      }
      var expectedTypesMessage = (expectedTypes.length > 0) ? ', expected one of type [' + expectedTypes.join(', ') + ']': '';
      return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` supplied to ' + ('`' + componentName + '`' + expectedTypesMessage + '.'));
    }
    return createChainableTypeChecker(validate);
  }

  function createNodeChecker() {
    function validate(props, propName, componentName, location, propFullName) {
      if (!isNode(props[propName])) {
        return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` supplied to ' + ('`' + componentName + '`, expected a ReactNode.'));
      }
      return null;
    }
    return createChainableTypeChecker(validate);
  }

  function invalidValidatorError(componentName, location, propFullName, key, type) {
    return new PropTypeError(
      (componentName || 'React class') + ': ' + location + ' type `' + propFullName + '.' + key + '` is invalid; ' +
      'it must be a function, usually from the `prop-types` package, but received `' + type + '`.'
    );
  }

  function createShapeTypeChecker(shapeTypes) {
    function validate(props, propName, componentName, location, propFullName) {
      var propValue = props[propName];
      var propType = getPropType(propValue);
      if (propType !== 'object') {
        return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` of type `' + propType + '` ' + ('supplied to `' + componentName + '`, expected `object`.'));
      }
      for (var key in shapeTypes) {
        var checker = shapeTypes[key];
        if (typeof checker !== 'function') {
          return invalidValidatorError(componentName, location, propFullName, key, getPreciseType(checker));
        }
        var error = checker(propValue, key, componentName, location, propFullName + '.' + key, ReactPropTypesSecret);
        if (error) {
          return error;
        }
      }
      return null;
    }
    return createChainableTypeChecker(validate);
  }

  function createStrictShapeTypeChecker(shapeTypes) {
    function validate(props, propName, componentName, location, propFullName) {
      var propValue = props[propName];
      var propType = getPropType(propValue);
      if (propType !== 'object') {
        return new PropTypeError('Invalid ' + location + ' `' + propFullName + '` of type `' + propType + '` ' + ('supplied to `' + componentName + '`, expected `object`.'));
      }
      // We need to check all keys in case some are required but missing from props.
      var allKeys = assign({}, props[propName], shapeTypes);
      for (var key in allKeys) {
        var checker = shapeTypes[key];
        if (has(shapeTypes, key) && typeof checker !== 'function') {
          return invalidValidatorError(componentName, location, propFullName, key, getPreciseType(checker));
        }
        if (!checker) {
          return new PropTypeError(
            'Invalid ' + location + ' `' + propFullName + '` key `' + key + '` supplied to `' + componentName + '`.' +
            '\nBad object: ' + JSON.stringify(props[propName], null, '  ') +
            '\nValid keys: ' + JSON.stringify(Object.keys(shapeTypes), null, '  ')
          );
        }
        var error = checker(propValue, key, componentName, location, propFullName + '.' + key, ReactPropTypesSecret);
        if (error) {
          return error;
        }
      }
      return null;
    }

    return createChainableTypeChecker(validate);
  }

  function isNode(propValue) {
    switch (typeof propValue) {
      case 'number':
      case 'string':
      case 'undefined':
        return true;
      case 'boolean':
        return !propValue;
      case 'object':
        if (Array.isArray(propValue)) {
          return propValue.every(isNode);
        }
        if (propValue === null || isValidElement(propValue)) {
          return true;
        }

        var iteratorFn = getIteratorFn(propValue);
        if (iteratorFn) {
          var iterator = iteratorFn.call(propValue);
          var step;
          if (iteratorFn !== propValue.entries) {
            while (!(step = iterator.next()).done) {
              if (!isNode(step.value)) {
                return false;
              }
            }
          } else {
            // Iterator will provide entry [k,v] tuples rather than values.
            while (!(step = iterator.next()).done) {
              var entry = step.value;
              if (entry) {
                if (!isNode(entry[1])) {
                  return false;
                }
              }
            }
          }
        } else {
          return false;
        }

        return true;
      default:
        return false;
    }
  }

  function isSymbol(propType, propValue) {
    // Native Symbol.
    if (propType === 'symbol') {
      return true;
    }

    // falsy value can't be a Symbol
    if (!propValue) {
      return false;
    }

    // 19.4.3.5 Symbol.prototype[@@toStringTag] === 'Symbol'
    if (propValue['@@toStringTag'] === 'Symbol') {
      return true;
    }

    // Fallback for non-spec compliant Symbols which are polyfilled.
    if (typeof Symbol === 'function' && propValue instanceof Symbol) {
      return true;
    }

    return false;
  }

  // Equivalent of `typeof` but with special handling for array and regexp.
  function getPropType(propValue) {
    var propType = typeof propValue;
    if (Array.isArray(propValue)) {
      return 'array';
    }
    if (propValue instanceof RegExp) {
      // Old webkits (at least until Android 4.0) return 'function' rather than
      // 'object' for typeof a RegExp. We'll normalize this here so that /bla/
      // passes PropTypes.object.
      return 'object';
    }
    if (isSymbol(propType, propValue)) {
      return 'symbol';
    }
    return propType;
  }

  // This handles more types than `getPropType`. Only used for error messages.
  // See `createPrimitiveTypeChecker`.
  function getPreciseType(propValue) {
    if (typeof propValue === 'undefined' || propValue === null) {
      return '' + propValue;
    }
    var propType = getPropType(propValue);
    if (propType === 'object') {
      if (propValue instanceof Date) {
        return 'date';
      } else if (propValue instanceof RegExp) {
        return 'regexp';
      }
    }
    return propType;
  }

  // Returns a string that is postfixed to a warning about an invalid type.
  // For example, "undefined" or "of type array"
  function getPostfixForTypeWarning(value) {
    var type = getPreciseType(value);
    switch (type) {
      case 'array':
      case 'object':
        return 'an ' + type;
      case 'boolean':
      case 'date':
      case 'regexp':
        return 'a ' + type;
      default:
        return type;
    }
  }

  // Returns class name of the object, if any.
  function getClassName(propValue) {
    if (!propValue.constructor || !propValue.constructor.name) {
      return ANONYMOUS;
    }
    return propValue.constructor.name;
  }

  ReactPropTypes.checkPropTypes = checkPropTypes;
  ReactPropTypes.resetWarningCache = checkPropTypes.resetWarningCache;
  ReactPropTypes.PropTypes = ReactPropTypes;

  return ReactPropTypes;
};

},{"./checkPropTypes":1,"./lib/ReactPropTypesSecret":5,"./lib/has":6,"object-assign":7,"react-is":11}],4:[function(require,module,exports){
/**
 * Copyright (c) 2013-present, Facebook, Inc.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

if (true) {
  var ReactIs = require('react-is');

  // By explicitly using `prop-types` you are opting into new development behavior.
  // http://fb.me/prop-types-in-prod
  var throwOnDirectAccess = true;
  module.exports = require('./factoryWithTypeCheckers')(ReactIs.isElement, throwOnDirectAccess);
} else {}

},{"./factoryWithThrowingShims":2,"./factoryWithTypeCheckers":3,"react-is":11}],5:[function(require,module,exports){
/**
 * Copyright (c) 2013-present, Facebook, Inc.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

var ReactPropTypesSecret = 'SECRET_DO_NOT_PASS_THIS_OR_YOU_WILL_BE_FIRED';

module.exports = ReactPropTypesSecret;

},{}],6:[function(require,module,exports){
module.exports = Function.call.bind(Object.prototype.hasOwnProperty);

},{}],7:[function(require,module,exports){
/*
object-assign
(c) Sindre Sorhus
@license MIT
*/

'use strict';
/* eslint-disable no-unused-vars */
var getOwnPropertySymbols = Object.getOwnPropertySymbols;
var hasOwnProperty = Object.prototype.hasOwnProperty;
var propIsEnumerable = Object.prototype.propertyIsEnumerable;

function toObject(val) {
	if (val === null || val === undefined) {
		throw new TypeError('Object.assign cannot be called with null or undefined');
	}

	return Object(val);
}

function shouldUseNative() {
	try {
		if (!Object.assign) {
			return false;
		}

		// Detect buggy property enumeration order in older V8 versions.

		// https://bugs.chromium.org/p/v8/issues/detail?id=4118
		var test1 = new String('abc');  // eslint-disable-line no-new-wrappers
		test1[5] = 'de';
		if (Object.getOwnPropertyNames(test1)[0] === '5') {
			return false;
		}

		// https://bugs.chromium.org/p/v8/issues/detail?id=3056
		var test2 = {};
		for (var i = 0; i < 10; i++) {
			test2['_' + String.fromCharCode(i)] = i;
		}
		var order2 = Object.getOwnPropertyNames(test2).map(function (n) {
			return test2[n];
		});
		if (order2.join('') !== '0123456789') {
			return false;
		}

		// https://bugs.chromium.org/p/v8/issues/detail?id=3056
		var test3 = {};
		'abcdefghijklmnopqrst'.split('').forEach(function (letter) {
			test3[letter] = letter;
		});
		if (Object.keys(Object.assign({}, test3)).join('') !==
				'abcdefghijklmnopqrst') {
			return false;
		}

		return true;
	} catch (err) {
		// We don't expect any of the above to throw, but better to be safe.
		return false;
	}
}

module.exports = shouldUseNative() ? Object.assign : function (target, source) {
	var from;
	var to = toObject(target);
	var symbols;

	for (var s = 1; s < arguments.length; s++) {
		from = Object(arguments[s]);

		for (var key in from) {
			if (hasOwnProperty.call(from, key)) {
				to[key] = from[key];
			}
		}

		if (getOwnPropertySymbols) {
			symbols = getOwnPropertySymbols(from);
			for (var i = 0; i < symbols.length; i++) {
				if (propIsEnumerable.call(from, symbols[i])) {
					to[symbols[i]] = from[symbols[i]];
				}
			}
		}
	}

	return to;
};

},{}],8:[function(require,module,exports){
// shim for using process in browser
var process = module.exports = {};

// cached from whatever global is present so that test runners that stub it
// don't break things.  But we need to wrap it in a try catch in case it is
// wrapped in strict mode code which doesn't define any globals.  It's inside a
// function because try/catches deoptimize in certain engines.

var cachedSetTimeout;
var cachedClearTimeout;

function defaultSetTimout() {
    throw new Error('setTimeout has not been defined');
}
function defaultClearTimeout () {
    throw new Error('clearTimeout has not been defined');
}
(function () {
    try {
        if (typeof setTimeout === 'function') {
            cachedSetTimeout = setTimeout;
        } else {
            cachedSetTimeout = defaultSetTimout;
        }
    } catch (e) {
        cachedSetTimeout = defaultSetTimout;
    }
    try {
        if (typeof clearTimeout === 'function') {
            cachedClearTimeout = clearTimeout;
        } else {
            cachedClearTimeout = defaultClearTimeout;
        }
    } catch (e) {
        cachedClearTimeout = defaultClearTimeout;
    }
} ())
function runTimeout(fun) {
    if (cachedSetTimeout === setTimeout) {
        //normal enviroments in sane situations
        return setTimeout(fun, 0);
    }
    // if setTimeout wasn't available but was latter defined
    if ((cachedSetTimeout === defaultSetTimout || !cachedSetTimeout) && setTimeout) {
        cachedSetTimeout = setTimeout;
        return setTimeout(fun, 0);
    }
    try {
        // when when somebody has screwed with setTimeout but no I.E. maddness
        return cachedSetTimeout(fun, 0);
    } catch(e){
        try {
            // When we are in I.E. but the script has been evaled so I.E. doesn't trust the global object when called normally
            return cachedSetTimeout.call(null, fun, 0);
        } catch(e){
            // same as above but when it's a version of I.E. that must have the global object for 'this', hopfully our context correct otherwise it will throw a global error
            return cachedSetTimeout.call(this, fun, 0);
        }
    }


}
function runClearTimeout(marker) {
    if (cachedClearTimeout === clearTimeout) {
        //normal enviroments in sane situations
        return clearTimeout(marker);
    }
    // if clearTimeout wasn't available but was latter defined
    if ((cachedClearTimeout === defaultClearTimeout || !cachedClearTimeout) && clearTimeout) {
        cachedClearTimeout = clearTimeout;
        return clearTimeout(marker);
    }
    try {
        // when when somebody has screwed with setTimeout but no I.E. maddness
        return cachedClearTimeout(marker);
    } catch (e){
        try {
            // When we are in I.E. but the script has been evaled so I.E. doesn't  trust the global object when called normally
            return cachedClearTimeout.call(null, marker);
        } catch (e){
            // same as above but when it's a version of I.E. that must have the global object for 'this', hopfully our context correct otherwise it will throw a global error.
            // Some versions of I.E. have different rules for clearTimeout vs setTimeout
            return cachedClearTimeout.call(this, marker);
        }
    }



}
var queue = [];
var draining = false;
var currentQueue;
var queueIndex = -1;

function cleanUpNextTick() {
    if (!draining || !currentQueue) {
        return;
    }
    draining = false;
    if (currentQueue.length) {
        queue = currentQueue.concat(queue);
    } else {
        queueIndex = -1;
    }
    if (queue.length) {
        drainQueue();
    }
}

function drainQueue() {
    if (draining) {
        return;
    }
    var timeout = runTimeout(cleanUpNextTick);
    draining = true;

    var len = queue.length;
    while(len) {
        currentQueue = queue;
        queue = [];
        while (++queueIndex < len) {
            if (currentQueue) {
                currentQueue[queueIndex].run();
            }
        }
        queueIndex = -1;
        len = queue.length;
    }
    currentQueue = null;
    draining = false;
    runClearTimeout(timeout);
}

process.nextTick = function (fun) {
    var args = new Array(arguments.length - 1);
    if (arguments.length > 1) {
        for (var i = 1; i < arguments.length; i++) {
            args[i - 1] = arguments[i];
        }
    }
    queue.push(new Item(fun, args));
    if (queue.length === 1 && !draining) {
        runTimeout(drainQueue);
    }
};

// v8 likes predictible objects
function Item(fun, array) {
    this.fun = fun;
    this.array = array;
}
Item.prototype.run = function () {
    this.fun.apply(null, this.array);
};
process.title = 'browser';
process.browser = true;
process.env = {};
process.argv = [];
process.version = ''; // empty string to avoid regexp issues
process.versions = {};

function noop() {}

process.on = noop;
process.addListener = noop;
process.once = noop;
process.off = noop;
process.removeListener = noop;
process.removeAllListeners = noop;
process.emit = noop;
process.prependListener = noop;
process.prependOnceListener = noop;

process.listeners = function (name) { return [] }

process.binding = function (name) {
    throw new Error('process.binding is not supported');
};

process.cwd = function () { return '/' };
process.chdir = function (dir) {
    throw new Error('process.chdir is not supported');
};
process.umask = function() { return 0; };

},{}],9:[function(require,module,exports){
(function (process){(function (){
/** @license React v16.13.1
 * react-is.development.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';



if (process.env.NODE_ENV !== "production") {
  (function() {
'use strict';

// The Symbol used to tag the ReactElement-like types. If there is no native Symbol
// nor polyfill, then a plain number is used for performance.
var hasSymbol = typeof Symbol === 'function' && Symbol.for;
var REACT_ELEMENT_TYPE = hasSymbol ? Symbol.for('react.element') : 0xeac7;
var REACT_PORTAL_TYPE = hasSymbol ? Symbol.for('react.portal') : 0xeaca;
var REACT_FRAGMENT_TYPE = hasSymbol ? Symbol.for('react.fragment') : 0xeacb;
var REACT_STRICT_MODE_TYPE = hasSymbol ? Symbol.for('react.strict_mode') : 0xeacc;
var REACT_PROFILER_TYPE = hasSymbol ? Symbol.for('react.profiler') : 0xead2;
var REACT_PROVIDER_TYPE = hasSymbol ? Symbol.for('react.provider') : 0xeacd;
var REACT_CONTEXT_TYPE = hasSymbol ? Symbol.for('react.context') : 0xeace; // TODO: We don't use AsyncMode or ConcurrentMode anymore. They were temporary
// (unstable) APIs that have been removed. Can we remove the symbols?

var REACT_ASYNC_MODE_TYPE = hasSymbol ? Symbol.for('react.async_mode') : 0xeacf;
var REACT_CONCURRENT_MODE_TYPE = hasSymbol ? Symbol.for('react.concurrent_mode') : 0xeacf;
var REACT_FORWARD_REF_TYPE = hasSymbol ? Symbol.for('react.forward_ref') : 0xead0;
var REACT_SUSPENSE_TYPE = hasSymbol ? Symbol.for('react.suspense') : 0xead1;
var REACT_SUSPENSE_LIST_TYPE = hasSymbol ? Symbol.for('react.suspense_list') : 0xead8;
var REACT_MEMO_TYPE = hasSymbol ? Symbol.for('react.memo') : 0xead3;
var REACT_LAZY_TYPE = hasSymbol ? Symbol.for('react.lazy') : 0xead4;
var REACT_BLOCK_TYPE = hasSymbol ? Symbol.for('react.block') : 0xead9;
var REACT_FUNDAMENTAL_TYPE = hasSymbol ? Symbol.for('react.fundamental') : 0xead5;
var REACT_RESPONDER_TYPE = hasSymbol ? Symbol.for('react.responder') : 0xead6;
var REACT_SCOPE_TYPE = hasSymbol ? Symbol.for('react.scope') : 0xead7;

function isValidElementType(type) {
  return typeof type === 'string' || typeof type === 'function' || // Note: its typeof might be other than 'symbol' or 'number' if it's a polyfill.
  type === REACT_FRAGMENT_TYPE || type === REACT_CONCURRENT_MODE_TYPE || type === REACT_PROFILER_TYPE || type === REACT_STRICT_MODE_TYPE || type === REACT_SUSPENSE_TYPE || type === REACT_SUSPENSE_LIST_TYPE || typeof type === 'object' && type !== null && (type.$$typeof === REACT_LAZY_TYPE || type.$$typeof === REACT_MEMO_TYPE || type.$$typeof === REACT_PROVIDER_TYPE || type.$$typeof === REACT_CONTEXT_TYPE || type.$$typeof === REACT_FORWARD_REF_TYPE || type.$$typeof === REACT_FUNDAMENTAL_TYPE || type.$$typeof === REACT_RESPONDER_TYPE || type.$$typeof === REACT_SCOPE_TYPE || type.$$typeof === REACT_BLOCK_TYPE);
}

function typeOf(object) {
  if (typeof object === 'object' && object !== null) {
    var $$typeof = object.$$typeof;

    switch ($$typeof) {
      case REACT_ELEMENT_TYPE:
        var type = object.type;

        switch (type) {
          case REACT_ASYNC_MODE_TYPE:
          case REACT_CONCURRENT_MODE_TYPE:
          case REACT_FRAGMENT_TYPE:
          case REACT_PROFILER_TYPE:
          case REACT_STRICT_MODE_TYPE:
          case REACT_SUSPENSE_TYPE:
            return type;

          default:
            var $$typeofType = type && type.$$typeof;

            switch ($$typeofType) {
              case REACT_CONTEXT_TYPE:
              case REACT_FORWARD_REF_TYPE:
              case REACT_LAZY_TYPE:
              case REACT_MEMO_TYPE:
              case REACT_PROVIDER_TYPE:
                return $$typeofType;

              default:
                return $$typeof;
            }

        }

      case REACT_PORTAL_TYPE:
        return $$typeof;
    }
  }

  return undefined;
} // AsyncMode is deprecated along with isAsyncMode

var AsyncMode = REACT_ASYNC_MODE_TYPE;
var ConcurrentMode = REACT_CONCURRENT_MODE_TYPE;
var ContextConsumer = REACT_CONTEXT_TYPE;
var ContextProvider = REACT_PROVIDER_TYPE;
var Element = REACT_ELEMENT_TYPE;
var ForwardRef = REACT_FORWARD_REF_TYPE;
var Fragment = REACT_FRAGMENT_TYPE;
var Lazy = REACT_LAZY_TYPE;
var Memo = REACT_MEMO_TYPE;
var Portal = REACT_PORTAL_TYPE;
var Profiler = REACT_PROFILER_TYPE;
var StrictMode = REACT_STRICT_MODE_TYPE;
var Suspense = REACT_SUSPENSE_TYPE;
var hasWarnedAboutDeprecatedIsAsyncMode = false; // AsyncMode should be deprecated

function isAsyncMode(object) {
  {
    if (!hasWarnedAboutDeprecatedIsAsyncMode) {
      hasWarnedAboutDeprecatedIsAsyncMode = true; // Using console['warn'] to evade Babel and ESLint

      console['warn']('The ReactIs.isAsyncMode() alias has been deprecated, ' + 'and will be removed in React 17+. Update your code to use ' + 'ReactIs.isConcurrentMode() instead. It has the exact same API.');
    }
  }

  return isConcurrentMode(object) || typeOf(object) === REACT_ASYNC_MODE_TYPE;
}
function isConcurrentMode(object) {
  return typeOf(object) === REACT_CONCURRENT_MODE_TYPE;
}
function isContextConsumer(object) {
  return typeOf(object) === REACT_CONTEXT_TYPE;
}
function isContextProvider(object) {
  return typeOf(object) === REACT_PROVIDER_TYPE;
}
function isElement(object) {
  return typeof object === 'object' && object !== null && object.$$typeof === REACT_ELEMENT_TYPE;
}
function isForwardRef(object) {
  return typeOf(object) === REACT_FORWARD_REF_TYPE;
}
function isFragment(object) {
  return typeOf(object) === REACT_FRAGMENT_TYPE;
}
function isLazy(object) {
  return typeOf(object) === REACT_LAZY_TYPE;
}
function isMemo(object) {
  return typeOf(object) === REACT_MEMO_TYPE;
}
function isPortal(object) {
  return typeOf(object) === REACT_PORTAL_TYPE;
}
function isProfiler(object) {
  return typeOf(object) === REACT_PROFILER_TYPE;
}
function isStrictMode(object) {
  return typeOf(object) === REACT_STRICT_MODE_TYPE;
}
function isSuspense(object) {
  return typeOf(object) === REACT_SUSPENSE_TYPE;
}

exports.AsyncMode = AsyncMode;
exports.ConcurrentMode = ConcurrentMode;
exports.ContextConsumer = ContextConsumer;
exports.ContextProvider = ContextProvider;
exports.Element = Element;
exports.ForwardRef = ForwardRef;
exports.Fragment = Fragment;
exports.Lazy = Lazy;
exports.Memo = Memo;
exports.Portal = Portal;
exports.Profiler = Profiler;
exports.StrictMode = StrictMode;
exports.Suspense = Suspense;
exports.isAsyncMode = isAsyncMode;
exports.isConcurrentMode = isConcurrentMode;
exports.isContextConsumer = isContextConsumer;
exports.isContextProvider = isContextProvider;
exports.isElement = isElement;
exports.isForwardRef = isForwardRef;
exports.isFragment = isFragment;
exports.isLazy = isLazy;
exports.isMemo = isMemo;
exports.isPortal = isPortal;
exports.isProfiler = isProfiler;
exports.isStrictMode = isStrictMode;
exports.isSuspense = isSuspense;
exports.isValidElementType = isValidElementType;
exports.typeOf = typeOf;
  })();
}

}).call(this)}).call(this,require('_process'))
},{"_process":8}],10:[function(require,module,exports){
/** @license React v16.13.1
 * react-is.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';var b="function"===typeof Symbol&&Symbol.for,c=b?Symbol.for("react.element"):60103,d=b?Symbol.for("react.portal"):60106,e=b?Symbol.for("react.fragment"):60107,f=b?Symbol.for("react.strict_mode"):60108,g=b?Symbol.for("react.profiler"):60114,h=b?Symbol.for("react.provider"):60109,k=b?Symbol.for("react.context"):60110,l=b?Symbol.for("react.async_mode"):60111,m=b?Symbol.for("react.concurrent_mode"):60111,n=b?Symbol.for("react.forward_ref"):60112,p=b?Symbol.for("react.suspense"):60113,q=b?
Symbol.for("react.suspense_list"):60120,r=b?Symbol.for("react.memo"):60115,t=b?Symbol.for("react.lazy"):60116,v=b?Symbol.for("react.block"):60121,w=b?Symbol.for("react.fundamental"):60117,x=b?Symbol.for("react.responder"):60118,y=b?Symbol.for("react.scope"):60119;
function z(a){if("object"===typeof a&&null!==a){var u=a.$$typeof;switch(u){case c:switch(a=a.type,a){case l:case m:case e:case g:case f:case p:return a;default:switch(a=a&&a.$$typeof,a){case k:case n:case t:case r:case h:return a;default:return u}}case d:return u}}}function A(a){return z(a)===m}exports.AsyncMode=l;exports.ConcurrentMode=m;exports.ContextConsumer=k;exports.ContextProvider=h;exports.Element=c;exports.ForwardRef=n;exports.Fragment=e;exports.Lazy=t;exports.Memo=r;exports.Portal=d;
exports.Profiler=g;exports.StrictMode=f;exports.Suspense=p;exports.isAsyncMode=function(a){return A(a)||z(a)===l};exports.isConcurrentMode=A;exports.isContextConsumer=function(a){return z(a)===k};exports.isContextProvider=function(a){return z(a)===h};exports.isElement=function(a){return"object"===typeof a&&null!==a&&a.$$typeof===c};exports.isForwardRef=function(a){return z(a)===n};exports.isFragment=function(a){return z(a)===e};exports.isLazy=function(a){return z(a)===t};
exports.isMemo=function(a){return z(a)===r};exports.isPortal=function(a){return z(a)===d};exports.isProfiler=function(a){return z(a)===g};exports.isStrictMode=function(a){return z(a)===f};exports.isSuspense=function(a){return z(a)===p};
exports.isValidElementType=function(a){return"string"===typeof a||"function"===typeof a||a===e||a===m||a===g||a===f||a===p||a===q||"object"===typeof a&&null!==a&&(a.$$typeof===t||a.$$typeof===r||a.$$typeof===h||a.$$typeof===k||a.$$typeof===n||a.$$typeof===w||a.$$typeof===x||a.$$typeof===y||a.$$typeof===v)};exports.typeOf=z;

},{}],11:[function(require,module,exports){
(function (process){(function (){
'use strict';

if (process.env.NODE_ENV === 'production') {
  module.exports = require('./cjs/react-is.production.min.js');
} else {
  module.exports = require('./cjs/react-is.development.js');
}

}).call(this)}).call(this,require('_process'))
},{"./cjs/react-is.development.js":9,"./cjs/react-is.production.min.js":10,"_process":8}]},{},[4])(4)
});


/***/ })
/******/ 	]);
/************************************************************************/
/******/ 	// The module cache
/******/ 	var __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		var cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/compat get default export */
/******/ 	(() => {
/******/ 		// getDefaultExport function for compatibility with non-harmony modules
/******/ 		__webpack_require__.n = (module) => {
/******/ 			var getter = module && module.__esModule ?
/******/ 				() => (module['default']) :
/******/ 				() => (module);
/******/ 			__webpack_require__.d(getter, { a: getter });
/******/ 			return getter;
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/define property getters */
/******/ 	(() => {
/******/ 		// define getter functions for harmony exports
/******/ 		__webpack_require__.d = (exports, definition) => {
/******/ 			for(var key in definition) {
/******/ 				if(__webpack_require__.o(definition, key) && !__webpack_require__.o(exports, key)) {
/******/ 					Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 				}
/******/ 			}
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/hasOwnProperty shorthand */
/******/ 	(() => {
/******/ 		__webpack_require__.o = (obj, prop) => (Object.prototype.hasOwnProperty.call(obj, prop))
/******/ 	})();
/******/ 	
/************************************************************************/
// This entry needs to be wrapped in an IIFE because it needs to be in strict mode.
(() => {
"use strict";

;// external "React"
const external_React_namespaceObject = React;
var external_React_default = /*#__PURE__*/__webpack_require__.n(external_React_namespaceObject);
;// external "ReactDOM"
const external_ReactDOM_namespaceObject = ReactDOM;
;// ./content-src/components/MSLocalized.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */


const CONFIGURABLE_STYLES = ["background", "color", "display", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "marginBlock", "marginBlockStart", "marginBlockEnd", "marginInline", "paddingBlock", "paddingBlockStart", "paddingBlockEnd", "paddingInline", "paddingInlineStart", "paddingInlineEnd", "textAlign", "textWrap", "whiteSpace", "width", "height", "border", "borderBlockStart", "borderBlockEnd", "top", "bottom", "left", "right", "inset", "insetBlock", "insetInline", "minHeight", "minWidth", "maxWidth"];
const ZAP_SIZE_THRESHOLD = 160;

/**
 * Picks the CONFIGURABLE_STYLES entries present on `source` into a style
 * object.
 */
function pickConfigurableStyles(source) {
  const style = {};
  for (const styleProp of CONFIGURABLE_STYLES) {
    if (source[styleProp] !== undefined) {
      style[styleProp] = source[styleProp];
    }
  }
  return style;
}

/**
 * Resolves which icon URL to use.
 */
function resolveImageSrc({
  imageURL,
  rtlImageURL
}) {
  const isRTL = typeof document !== "undefined" && document.documentElement.matches(":dir(rtl)");
  return isRTL && rtlImageURL ? rtlImageURL : imageURL;
}

/**
 * Based on the .text prop, localizes an inner element if a string_id
 * is provided, OR renders plain text, OR hides it if nothing is provided.
 * Allows configuring of some styles including zap underline and color.
 *
 * Examples:
 *
 * Localized text
 * ftl:
 *  title = Welcome
 * jsx:
 *   <Localized text={{string_id: "title"}}><h1 /></Localized>
 * output:
 *   <h1 data-l10n-id="title">Welcome</h1>
 *
 * Unlocalized text
 * jsx:
 *   <Localized text="Welcome"><h1 /></Localized>
 *   <Localized text={{raw: "Welcome"}}><h1 /></Localized>
 * output:
 *   <h1>Welcome</h1>
 *
 * Localized text with inline icons
 * ftl:
 *  subtitle = Use <img data-l10n-name="my-icon" alt="My icon"/> for every account
 * jsx:
 *   <Localized text={{
 *     string_id: "subtitle",
 *     inline_icons: {
 *       "my-icon": { imageURL: "chrome://...", rtlImageURL: "chrome://..." }
 *     }
 *   }}><p /></Localized>
 * output:
 *   <p data-l10n-id="subtitle">
 *     Use <img data-l10n-name="my-icon" class="inline-icon" src="chrome://..." alt="My icon"/> for every account
 *   </p>
 */

const Localized = ({
  text,
  children
}) => {
  // Dynamically determine the size of the zap style.
  const zapRef = /*#__PURE__*/external_React_default().createRef();
  (0,external_React_namespaceObject.useEffect)(() => {
    const {
      current
    } = zapRef;
    if (current) {
      requestAnimationFrame(() => current?.classList.replace("short", current.getBoundingClientRect().width > ZAP_SIZE_THRESHOLD ? "long" : "short"));
    }
  });

  // Skip rendering of children with no text.
  if (!text) {
    return null;
  }

  // Allow augmenting existing child container properties.
  const props = {
    children: [],
    className: "",
    style: {},
    ...children?.props
  };
  // Support nested Localized by starting with their children.
  const textNodes = Array.isArray(props.children) ? props.children : [props.children];

  // Pick desired fluent or raw/plain text to render.
  if (text.string_id) {
    // Set the key so React knows not to reuse when switching to plain text.
    props.key = text.string_id;
    props["data-l10n-id"] = text.string_id;
    if (text.args) {
      props["data-l10n-args"] = JSON.stringify(text.args);
    }
  } else if (text.raw) {
    textNodes.push(text.raw);
  } else if (typeof text === "string") {
    textNodes.push(text);
  }

  // Add zap style and content in a way that allows fluent to insert too.
  if (text.zap) {
    props.className += " welcomeZap";
    textNodes.push(/*#__PURE__*/external_React_default().createElement("span", {
      className: "short zap",
      "data-l10n-name": "zap",
      ref: zapRef
    }, text.zap));
  }

  // Slot inline icons into the localized string. Each entry maps a Fluent
  // data-l10n-name to an icon object, and Fluent inserts the matching <img>
  // wherever <img data-l10n-name="..."/> appears in the string.
  if (text.string_id && text.inline_icons) {
    for (const [l10nName, icon] of Object.entries(text.inline_icons)) {
      textNodes.push(/*#__PURE__*/external_React_default().createElement("img", {
        key: l10nName,
        "data-l10n-name": l10nName,
        className: "inline-icon",
        src: resolveImageSrc(icon)
      }));
    }
  }
  if (text.aria_label) {
    props["aria-label"] = text.aria_label;
  }

  // Apply certain configurable styles.
  Object.assign(props.style, pickConfigurableStyles(text));
  return /*#__PURE__*/external_React_default().cloneElement(
  // Provide a default container for the text if necessary.
  children ?? /*#__PURE__*/external_React_default().createElement("span", null), props,
  // Conditionally pass in as void elements can't accept empty array.
  textNodes.length ? textNodes : null);
};
;// ./content-src/lib/multistage-utils.mjs
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

// If the container has a "page" data attribute, then this is
// a Spotlight modal or Feature Callout. Otherwise, this is
// about:welcome and we should return the current page.
const page =
  document.querySelector(
    "#multi-stage-message-root.onboardingContainer[data-page]"
  )?.dataset.page || document.location.href;

const MultiStageUtils = {
  handleUserAction(action) {
    return window.AWSendToParent("SPECIAL_ACTION", action);
  },
  handleImpressionAction(action, messageId, screenId) {
    return Promise.resolve(
      window.AWSendImpressionAction?.({
        action,
        message_id: messageId,
        screen_id: screenId,
      })
    ).then(fired => {
      // Record action telemetry only when the parent actually ran the action;
      // it may be rejected by the allowlist or suppressed by `once`.
      if (fired) {
        this.sendActionTelemetry(messageId, action.type, "IMPRESSION_ACTION");
      }
    });
  },
  sendImpressionTelemetry(messageId, context = {}) {
    window.AWSendEventTelemetry?.({
      event: "IMPRESSION",
      event_context: {
        ...context,
        page,
      },
      message_id: messageId,
    });
  },
  sendActionTelemetry(
    messageId,
    elementId,
    eventName = "CLICK_BUTTON",
    context = {}
  ) {
    const ping = {
      event: eventName,
      event_context: {
        source: elementId,
        page,
        ...context,
      },
      message_id: messageId,
    };
    window.AWSendEventTelemetry?.(ping);
  },
  sendDismissTelemetry(messageId, elementId, context = {}) {
    // Don't send DISMISS telemetry in spotlight modals since they already send
    // their own equivalent telemetry.
    if (page !== "spotlight") {
      this.sendActionTelemetry(messageId, elementId, "DISMISS", context);
    }
  },
  async fetchFlowParams(metricsFlowUri) {
    let flowParams;
    try {
      const response = await fetch(metricsFlowUri, {
        credentials: "omit",
      });
      if (response.status === 200) {
        const { deviceId, flowId, flowBeginTime } = await response.json();
        flowParams = { deviceId, flowId, flowBeginTime };
      } else {
        console.error("Non-200 response", response);
      }
    } catch (e) {
      flowParams = null;
    }
    return flowParams;
  },
  sendEvent(type, detail) {
    document.dispatchEvent(
      new CustomEvent(`AWPage:${type}`, {
        bubbles: true,
        detail,
      })
    );
  },
  getLoadingStrategyFor(url) {
    return url?.startsWith("http") ? "lazy" : "eager";
  },
  handleCampaignAction(action, messageId, context) {
    window.AWSendToParent("HANDLE_CAMPAIGN_ACTION", action).then(handled => {
      if (handled) {
        this.sendActionTelemetry(
          messageId,
          "CAMPAIGN_ACTION",
          "CLICK_BUTTON",
          context
        );
      }
    });
  },
  getValidStyle(style, validStyles, allowVars) {
    if (!style) {
      return null;
    }
    return Object.keys(style)
      .filter(
        key => validStyles.includes(key) || (allowVars && key.startsWith("--"))
      )
      .reduce((obj, key) => {
        obj[key] = style[key];
        return obj;
      }, {});
  },
  getTileStyle(tile, validStyle) {
    const preferredTileStyle = tile?.style;
    const legacyTileStyle = tile?.tiles?.style ?? null;

    return this.getValidStyle(
      preferredTileStyle ?? legacyTileStyle,
      validStyle,
      true
    );
  },
};

// EXTERNAL MODULE: ./node_modules/prop-types/prop-types.js
var prop_types = __webpack_require__(1);
var prop_types_default = /*#__PURE__*/__webpack_require__.n(prop_types);
;// ./content-src/components/LanguageSwitcher.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */





/**
 * The language switcher implements a hook that should be placed at a higher level
 * than the actual language switcher component, as it needs to preemptively fetch
 * and install langpacks for the user if there is a language mismatch screen.
 */
function useLanguageSwitcher(appAndSystemLocaleInfo, screens, screenIndex, setScreenIndex) {
  const languageMismatchScreenIndex = screens.findIndex(({
    id
  }) => id === "AW_LANGUAGE_MISMATCH");
  const mismatchScreen = screens[languageMismatchScreenIndex];

  // Ensure fluent messages have the negotiatedLanguage args set, as they are rendered
  // before the negotiatedLanguage is known. If the arg isn't present then Firefox will
  // crash in development mode.
  (0,external_React_namespaceObject.useEffect)(() => {
    if (mismatchScreen?.content?.languageSwitcher) {
      for (const text of Object.values(mismatchScreen.content.languageSwitcher)) {
        if (text?.args && text.args.negotiatedLanguage === undefined) {
          text.args.negotiatedLanguage = "";
        }
      }
    }
  }, [mismatchScreen]);

  // If there is a mismatch, then Firefox can negotiate a better langpack to offer
  // the user.
  const [negotiatedLanguage, setNegotiatedLanguage] = (0,external_React_namespaceObject.useState)(null);
  (0,external_React_namespaceObject.useEffect)(function getNegotiatedLanguage() {
    if (!appAndSystemLocaleInfo) {
      return;
    }
    if (appAndSystemLocaleInfo.matchType !== "language-mismatch") {
      // There is no language mismatch, so there is no need to negotiate a langpack.
      return;
    }
    (async () => {
      const {
        langPack,
        langPackDisplayName
      } = await window.AWNegotiateLangPackForLanguageMismatch(appAndSystemLocaleInfo);
      if (langPack) {
        setNegotiatedLanguage({
          langPackDisplayName,
          appDisplayName: appAndSystemLocaleInfo.displayNames.appLanguage,
          langPack,
          requestSystemLocales: [langPack.target_locale, appAndSystemLocaleInfo.appLocaleRaw],
          originalAppLocales: [appAndSystemLocaleInfo.appLocaleRaw]
        });
      } else {
        setNegotiatedLanguage({
          langPackDisplayName: null,
          appDisplayName: null,
          langPack: null,
          requestSystemLocales: null
        });
      }
    })();
  }, [appAndSystemLocaleInfo]);

  /**
   * @type {
   *  "before-installation"
   *  | "installing"
   *  | "installed"
   *  | "installation-error"
   *  | "none-available"
   * }
   */
  const [langPackInstallPhase, setLangPackInstallPhase] = (0,external_React_namespaceObject.useState)("before-installation");
  (0,external_React_namespaceObject.useEffect)(function ensureLangPackInstalled() {
    if (!negotiatedLanguage) {
      // There are no negotiated languages to download yet.
      return;
    }
    setLangPackInstallPhase("installing");
    window.AWEnsureLangPackInstalled(negotiatedLanguage, mismatchScreen?.content).then(content => {
      // Update screen content with strings that might have changed.
      mismatchScreen.content = content;
      setLangPackInstallPhase("installed");
    }, error => {
      console.error(error);
      setLangPackInstallPhase("installation-error");
    });
  }, [negotiatedLanguage, mismatchScreen]);
  const [languageFilteredScreens, setLanguageFilteredScreens] = (0,external_React_namespaceObject.useState)(screens);
  (0,external_React_namespaceObject.useEffect)(function filterScreen() {
    // Remove the language screen if it exists (already removed for no live
    // reload) and we either don't-need-to or can't switch.
    if (mismatchScreen && (appAndSystemLocaleInfo?.matchType !== "language-mismatch" || negotiatedLanguage?.langPack === null)) {
      if (screenIndex > languageMismatchScreenIndex) {
        setScreenIndex(screenIndex - 1);
      }
      setLanguageFilteredScreens(screens.filter(s => s.id !== "AW_LANGUAGE_MISMATCH"));
    } else {
      setLanguageFilteredScreens(screens);
    }
  },
  // Removing screenIndex as a dependency as it's causing infinite re-renders (1873019)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [appAndSystemLocaleInfo?.matchType, languageMismatchScreenIndex, negotiatedLanguage, mismatchScreen, screens, setScreenIndex]);
  return {
    negotiatedLanguage,
    langPackInstallPhase,
    languageFilteredScreens
  };
}

/**
 * The language switcher is a separate component as it needs to perform some asynchronous
 * network actions such as retrieving the list of langpacks available, and downloading
 * a new langpack. On a fast connection, this won't be noticeable, but on slow or unreliable
 * internet this may fail for a user.
 */
function LanguageSwitcher(props) {
  const {
    content,
    handleAction,
    negotiatedLanguage,
    langPackInstallPhase,
    messageId
  } = props;
  const [isAwaitingLangpack, setIsAwaitingLangpack] = (0,external_React_namespaceObject.useState)(false);

  // Determine the status of the langpack installation.
  (0,external_React_namespaceObject.useEffect)(() => {
    if (isAwaitingLangpack && langPackInstallPhase !== "installing") {
      window.AWSetRequestedLocales(negotiatedLanguage.requestSystemLocales);
      requestAnimationFrame(() => {
        handleAction(
        // Simulate the click event.
        {
          currentTarget: {
            value: "download_complete"
          }
        });
      });
    }
  }, [handleAction, isAwaitingLangpack, langPackInstallPhase, negotiatedLanguage?.requestSystemLocales]);
  let showWaitingScreen = false;
  let showPreloadingScreen = false;
  let showReadyScreen = false;
  if (isAwaitingLangpack && langPackInstallPhase !== "installed") {
    showWaitingScreen = true;
  } else if (langPackInstallPhase === "before-installation") {
    showPreloadingScreen = true;
  } else {
    showReadyScreen = true;
  }

  // Use {display: "none"} rather than if statements to prevent layout thrashing with
  // the localized text elements rendering as blank, then filling in the text.
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "action-buttons language-switcher-container"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    style: {
      display: showPreloadingScreen ? "block" : "none"
    }
  }, /*#__PURE__*/external_React_default().createElement("button", {
    className: "primary",
    value: "primary_button",
    disabled: true,
    type: "button"
  }, /*#__PURE__*/external_React_default().createElement("img", {
    className: "language-loader",
    src: "chrome://global/skin/icons/loading.svg",
    alt: ""
  }), /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.languageSwitcher.waiting
  })), /*#__PURE__*/external_React_default().createElement("div", {
    className: "secondary-cta"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.languageSwitcher.skip
  }, /*#__PURE__*/external_React_default().createElement("button", {
    value: "decline_waiting",
    type: "button",
    className: "secondary text-link arrow-icon",
    onClick: handleAction
  })))), /*#__PURE__*/external_React_default().createElement("div", {
    style: {
      display: showWaitingScreen ? "block" : "none"
    }
  }, /*#__PURE__*/external_React_default().createElement("button", {
    className: "primary",
    value: "primary_button",
    disabled: true,
    type: "button"
  }, /*#__PURE__*/external_React_default().createElement("img", {
    className: "language-loader",
    src: "chrome://global/skin/icons/loading.svg",
    alt: ""
  }), /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.languageSwitcher.downloading
  })), /*#__PURE__*/external_React_default().createElement("div", {
    className: "secondary-cta"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.languageSwitcher.cancel
  }, /*#__PURE__*/external_React_default().createElement("button", {
    type: "button",
    className: "secondary text-link",
    onClick: () => {
      setIsAwaitingLangpack(false);
      handleAction({
        currentTarget: {
          value: "cancel_waiting"
        }
      });
    }
  })))), /*#__PURE__*/external_React_default().createElement("div", {
    style: {
      display: showReadyScreen ? "block" : "none"
    }
  }, /*#__PURE__*/external_React_default().createElement("div", null, /*#__PURE__*/external_React_default().createElement("button", {
    className: "primary",
    value: "primary_button",
    onClick: () => {
      MultiStageUtils.sendActionTelemetry(messageId, "download_langpack", "CLICK_BUTTON");
      setIsAwaitingLangpack(true);
    }
  }, content.languageSwitcher.switch ? /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.languageSwitcher.switch
  }) :
  // This is the localized name from the Intl.DisplayNames API.
  negotiatedLanguage?.langPackDisplayName)), /*#__PURE__*/external_React_default().createElement("div", null, /*#__PURE__*/external_React_default().createElement("button", {
    type: "button",
    className: "primary",
    value: "decline",
    onClick: event => {
      window.AWSetRequestedLocales(negotiatedLanguage.originalAppLocales);
      handleAction(event);
    }
  }, content.languageSwitcher.continue ? /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.languageSwitcher.continue
  }) :
  // This is the localized name from the Intl.DisplayNames API.
  negotiatedLanguage?.appDisplayName))));
}
;// ./content-src/components/CTAParagraph.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




const CTAParagraph = props => {
  const {
    content,
    handleAction
  } = props;
  if (!content?.text) {
    return null;
  }
  const onClick = external_React_default().useCallback(event => {
    handleAction(event);
    event.preventDefault();
  }, [handleAction]);
  const keyPressedRef = external_React_default().useRef(false);
  return /*#__PURE__*/external_React_default().createElement("h2", {
    className: `cta-paragraph ${content?.info_tile ? "info-tile" : ""}`,
    style: {
      ...MultiStageUtils.getValidStyle(content?.style, CONFIGURABLE_STYLES)
    }
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "cta-paragraph-icon-wrapper"
  }, /*#__PURE__*/external_React_default().createElement("img", {
    className: "cta-paragraph-icon",
    src: content?.icon?.iconURL,
    style: MultiStageUtils.getValidStyle(content?.icon, CONFIGURABLE_STYLES)
  })), /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.text
  }, content.text.string_name && typeof handleAction === "function" ? /*#__PURE__*/external_React_default().createElement("span", {
    "data-l10n-id": content.text.string_id,
    onClick: onClick,
    onKeyDown: event => {
      keyPressedRef.current = ["Enter", " "].includes(event.key);
    },
    onKeyUp: event => {
      if (keyPressedRef.current && ["Enter", " "].includes(event.key)) {
        onClick(event);
      }
      keyPressedRef.current = false;
    },
    value: "cta_paragraph"
  }, " ", /*#__PURE__*/external_React_default().createElement("a", {
    "data-l10n-name": content.text.string_name,
    tabIndex: "0",
    role: "link"
  })) : null));
};
;// ./content-src/components/HeroImage.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



const HeroImage = props => {
  const {
    height,
    url,
    alt
  } = props;
  if (!url) {
    return null;
  }
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "hero-image"
  }, /*#__PURE__*/external_React_default().createElement("img", {
    style: height ? {
      height
    } : null,
    src: url,
    loading: MultiStageUtils.getLoadingStrategyFor(url),
    alt: alt || "",
    role: alt ? null : "presentation"
  }));
};
;// ./content-src/components/OnboardingVideo.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */


const OnboardingVideo = props => {
  const vidUrl = props.content.video_url;
  const autoplay = props.content.autoPlay;
  const handleVideoAction = event => {
    props.handleAction({
      currentTarget: {
        value: event
      }
    });
  };
  return /*#__PURE__*/external_React_default().createElement("div", null, /*#__PURE__*/external_React_default().createElement("video", {
    // eslint-disable-line jsx-a11y-x/media-has-caption
    controls: true,
    autoPlay: autoplay,
    src: vidUrl,
    width: "604px",
    height: "340px",
    onPlay: () => handleVideoAction("video_start"),
    onEnded: () => handleVideoAction("video_end")
  }, /*#__PURE__*/external_React_default().createElement("source", {
    src: vidUrl
  })));
};
;// ./content-src/components/SubmenuButton.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



const SubmenuButton = props => {
  return document.createXULElement ? /*#__PURE__*/external_React_default().createElement(SubmenuButtonInner, props) : null;
};
function translateMenuitem(item, element) {
  let {
    label
  } = item;
  if (!label) {
    return;
  }
  if (label.raw) {
    element.setAttribute("label", label.raw);
  }
  if (label.access_key) {
    element.setAttribute("accesskey", label.access_key);
  }
  if (label.aria_label) {
    element.setAttribute("aria-label", label.aria_label);
  }
  if (label.tooltip_text) {
    element.setAttribute("tooltiptext", label.tooltip_text);
  }
  if (label.string_id) {
    element.setAttribute("data-l10n-id", label.string_id);
    if (label.args) {
      element.setAttribute("data-l10n-args", JSON.stringify(label.args));
    }
  }
}
function addMenuitems(items, popup) {
  for (let item of items) {
    switch (item.type) {
      case "separator":
        popup.appendChild(document.createXULElement("menuseparator"));
        break;
      case "menu":
        {
          let menu = document.createXULElement("menu");
          menu.className = "fxms-multi-stage-menu";
          translateMenuitem(item, menu);
          if (item.id) {
            menu.value = item.id;
          }
          if (item.icon) {
            menu.classList.add("menu-iconic");
            menu.setAttribute("image", item.icon);
          }
          popup.appendChild(menu);
          let submenuPopup = document.createXULElement("menupopup");
          menu.appendChild(submenuPopup);
          addMenuitems(item.submenu, submenuPopup);
          break;
        }
      case "action":
        {
          let menuitem = document.createXULElement("menuitem");
          translateMenuitem(item, menuitem);
          menuitem.config = item;
          if (item.id) {
            menuitem.value = item.id;
          }
          if (item.icon) {
            menuitem.classList.add("menuitem-iconic");
            menuitem.setAttribute("image", item.icon);
          }
          popup.appendChild(menuitem);
          break;
        }
    }
  }
}
const SubmenuButtonInner = ({
  content,
  handleAction,
  buttonType = "submenu"
}) => {
  const ref = (0,external_React_namespaceObject.useRef)(null);
  const [isSubmenuExpanded, setIsSubmenuExpanded] = (0,external_React_namespaceObject.useState)(false);
  const hasDismissButton = content.dismiss_button;
  const buttonConfig = buttonType === "submenu" ? content.submenu_button : content.more_button;
  const isMoreButton = buttonType === "more";
  if (isMoreButton && hasDismissButton) {
    return null;
  }
  const isPrimary = buttonConfig?.style === "primary";
  const submenuItems = buttonConfig?.submenu || [];
  const buttonId = isMoreButton ? "more_button" : "submenu_button";
  const buttonValue = isMoreButton ? "more_button" : "submenu_button";
  const buttonClassName = isMoreButton ? "more-button" : `submenu-button ${isPrimary ? "primary" : "secondary"}`;
  const onCommand = (0,external_React_namespaceObject.useCallback)(event => {
    let {
      config
    } = event.target;
    let mockEvent = {
      currentTarget: ref.current,
      source: config.id,
      name: "command",
      action: config.action
    };
    handleAction(mockEvent);
  }, [handleAction]);
  const onClick = (0,external_React_namespaceObject.useCallback)(() => {
    let button = ref.current;
    let submenu = button?.querySelector(".fxms-multi-stage-submenu");
    if (submenu && !button.hasAttribute("open")) {
      submenu.openPopup(button, {
        position: "after_end"
      });
    }
  }, []);
  (0,external_React_namespaceObject.useEffect)(() => {
    let button = ref.current;
    if (!button || button.querySelector(".fxms-multi-stage-submenu")) {
      return null;
    }
    let menupopup = document.createXULElement("menupopup");
    menupopup.className = "fxms-multi-stage-submenu";
    addMenuitems(submenuItems, menupopup);
    button.appendChild(menupopup);
    let stylesheet;
    if (!document.head.querySelector(`link[href="chrome://global/content/widgets.css"], link[href="chrome://global/skin/global.css"]`)) {
      stylesheet = document.createElement("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = "chrome://global/content/widgets.css";
      document.head.appendChild(stylesheet);
    }
    if (!menupopup.listenersRegistered) {
      menupopup.addEventListener("command", onCommand);
      menupopup.addEventListener("popupshowing", event => {
        if (event.target === menupopup && event.target.anchorNode) {
          event.target.anchorNode.toggleAttribute("open", true);
          setIsSubmenuExpanded(true);
        }
      });
      menupopup.addEventListener("popuphiding", event => {
        if (event.target === menupopup && event.target.anchorNode) {
          event.target.anchorNode.toggleAttribute("open", false);
          setIsSubmenuExpanded(false);
        }
      });
      menupopup.listenersRegistered = true;
    }
    return () => {
      menupopup?.remove();
      stylesheet?.remove();
    };
  }, [onCommand]); // eslint-disable-line react-hooks/exhaustive-deps

  // Don't render the button if there's no button config, or no items
  if (!buttonConfig || !submenuItems.length) {
    return null;
  }
  return /*#__PURE__*/external_React_default().createElement(Localized, {
    text: buttonConfig.label ?? {}
  }, /*#__PURE__*/external_React_default().createElement("button", {
    id: buttonId,
    className: buttonClassName,
    value: buttonValue,
    onClick: onClick,
    ref: ref,
    "aria-haspopup": "menu",
    "aria-expanded": isSubmenuExpanded,
    "aria-labelledby": !isMoreButton ? `${buttonConfig.attached_to || content.attached_to || ""} submenu_button`.trim() : null
  }));
};
;// ./content-src/components/AdditionalCTA.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




const AdditionalCTA = ({
  content,
  handleAction,
  activeMultiSelect,
  textInputs
}) => {
  let buttonStyle = "";
  const isSplitButton = content.submenu_button?.attached_to === "additional_button";
  let className = "additional-cta-box";
  if (isSplitButton) {
    className += " split-button-container";
  }
  if (!content.additional_button?.style) {
    buttonStyle = "primary";
  } else {
    buttonStyle = content.additional_button?.style === "link" ? "cta-link" : content.additional_button?.style;
  }
  const computeDisabled = external_React_default().useCallback(disabledValue => {
    if (disabledValue === "hasActiveMultiSelect") {
      if (!activeMultiSelect) {
        return true;
      }
      for (const key in activeMultiSelect) {
        if (activeMultiSelect[key]?.length > 0) {
          return false;
        }
      }
      return true;
    }
    if (disabledValue === "hasTextInput") {
      // For text input, we check if the user has entered any text in the
      // textarea(s) present on the screen.
      if (!textInputs) {
        return true;
      }
      return Object.values(textInputs).every(input => !input.isValid || input.value.trim().length === 0);
    }
    return disabledValue;
  }, [activeMultiSelect, textInputs]);
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: className
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.additional_button?.label
  }, /*#__PURE__*/external_React_default().createElement("button", {
    id: "additional_button",
    className: `${buttonStyle} additional-cta`,
    onClick: handleAction,
    value: "additional_button",
    disabled: computeDisabled(content.additional_button?.disabled)
  })), isSplitButton ? /*#__PURE__*/external_React_default().createElement(SubmenuButton, {
    content: content,
    handleAction: handleAction
  }) : null);
};
;// ./content-src/components/LinkParagraph.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



function renderSegment(segment, index, handleAction) {
  if (typeof segment === "string") {
    return segment;
  }
  if (segment?.imageURL) {
    return /*#__PURE__*/external_React_default().createElement("img", {
      key: index,
      className: "inline-icon",
      src: resolveImageSrc(segment),
      alt: segment.alt ?? "",
      style: pickConfigurableStyles(segment)
    });
  }
  if (segment?.action) {
    return /*#__PURE__*/external_React_default().createElement("a", {
      key: index,
      href: segment.href,
      value: segment.id,
      role: segment.href ? null : "link",
      className: "text-link",
      tabIndex: "0",
      onClick: event => {
        event.preventDefault();
        handleAction(event, segment.action);
      },
      onKeyPress: event => {
        if (event.key === "Enter" && !event.repeat) {
          event.preventDefault();
          handleAction(event, segment.action);
        }
      }
    }, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: segment
    }, /*#__PURE__*/external_React_default().createElement("span", null)));
  }
  if (segment?.href) {
    const action = {
      type: "OPEN_URL",
      data: {
        args: segment.href,
        where: segment.where || "tab"
      }
    };
    return /*#__PURE__*/external_React_default().createElement("a", {
      key: index,
      href: segment.href,
      className: "text-link",
      onClick: event => {
        event.preventDefault();
        handleAction(event, action);
      }
    }, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: segment
    }, /*#__PURE__*/external_React_default().createElement("span", null)));
  }
  if (segment?.link_key) {
    return (
      /*#__PURE__*/
      // eslint-disable-next-line jsx-a11y-x/anchor-is-valid
      external_React_default().createElement("a", {
        key: index,
        value: segment.link_key,
        role: "link",
        className: "text-link",
        tabIndex: "0",
        onClick: handleAction,
        onKeyPress: event => {
          if (event.key === "Enter" && !event.repeat) {
            handleAction(event);
          }
        }
      }, /*#__PURE__*/external_React_default().createElement(Localized, {
        text: segment
      }, /*#__PURE__*/external_React_default().createElement("span", null)))
    );
  }
  return /*#__PURE__*/external_React_default().createElement(Localized, {
    key: index,
    text: segment
  }, /*#__PURE__*/external_React_default().createElement("span", null));
}
const LinkParagraph = props => {
  const {
    text_content,
    handleAction
  } = props;
  const text = text_content?.text;
  const handleParagraphAction = (0,external_React_namespaceObject.useCallback)(event => {
    const anchor = event.target.closest("a");
    if (anchor) {
      handleAction({
        ...event,
        currentTarget: anchor
      });
    }
  }, [handleAction]);
  const onKeyPress = (0,external_React_namespaceObject.useCallback)(event => {
    if (event.key === "Enter" && !event.repeat) {
      handleParagraphAction(event);
    }
  }, [handleParagraphAction]);
  const paragraphClassName = text_content?.font_styles === "legal" ? "legal-paragraph" : "link-paragraph";
  if (Array.isArray(text)) {
    return /*#__PURE__*/external_React_default().createElement("p", {
      className: paragraphClassName,
      style: pickConfigurableStyles(text_content)
    }, text.map((segment, index) => renderSegment(segment, index, handleAction)));
  }
  return /*#__PURE__*/external_React_default().createElement(Localized, {
    text: text
  }, /*#__PURE__*/external_React_default().createElement("p", {
    className: paragraphClassName,
    onClick: handleParagraphAction,
    value: "link_paragraph",
    onKeyPress: onKeyPress
  }, text_content.link_keys?.map(link => /*#__PURE__*/external_React_default().createElement("a", {
    key: link,
    value: link,
    role: "link",
    className: "text-link",
    "data-l10n-name": link
    // must pass in tabIndex when no href is provided
    ,
    tabIndex: "0"
  }, " "))));
};
;// ./content-src/components/InstallButton.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



const Loader = () => {
  return /*#__PURE__*/external_React_default().createElement("button", {
    className: "primary"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "loaderContainer"
  }, /*#__PURE__*/external_React_default().createElement("span", {
    className: "loader"
  })));
};
const InstallButton = props => {
  // determine if the addon is already installed so the state is
  // consistent on refresh or navigation
  const [installing, setInstalling] = (0,external_React_namespaceObject.useState)(false);
  const [installComplete, setInstallComplete] = (0,external_React_namespaceObject.useState)(false);
  const defaultInstallLabel = {
    string_id: "amo-picker-install-button-label"
  };
  function getDefaultInstallCompleteLabel(addonType = "") {
    let defaultInstallCompleteLabel;
    if (addonType && addonType === "theme") {
      defaultInstallCompleteLabel = {
        string_id: "return-to-amo-theme-install-complete-label"
      };
    } else if (addonType && addonType === "extension") {
      defaultInstallCompleteLabel = {
        string_id: "return-to-amo-extension-install-complete-label"
      };
    } else {
      defaultInstallCompleteLabel = {
        string_id: "amo-picker-install-complete-label"
      };
    }
    return defaultInstallCompleteLabel;
  }
  (0,external_React_namespaceObject.useEffect)(() => {
    setInstallComplete(props.installedAddons?.includes(props.addonId));
  }, [props.addonId, props.installedAddons]);
  let buttonLabel = installComplete ? props.install_complete_label || getDefaultInstallCompleteLabel(props.addonType) : props.install_label || defaultInstallLabel;
  function onClick(event) {
    props.handleAction(event);
    // Replace the label with the spinner
    setInstalling(true);
    window.AWEnsureAddonInstalled(props.addonId).then(value => {
      if (value === "complete") {
        // Set the label to "Installed"
        setInstallComplete(true);
      }
      // Whether the addon installs or not, we want to remove the spinner
      setInstalling(false);
    });
  }
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "install-button-wrapper"
  }, installing ? /*#__PURE__*/external_React_default().createElement(Loader, null) : /*#__PURE__*/external_React_default().createElement(Localized, {
    text: buttonLabel
  }, /*#__PURE__*/external_React_default().createElement("button", {
    id: `install-button-${props.addonId}`,
    value: props.index,
    onClick: onClick,
    disabled: installComplete,
    className: "primary",
    "data-l10n-args": JSON.stringify({
      "addon-name": props.addonName ?? ""
    })
  })));
};
;// ./content-src/components/AddonsPicker.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */





const AddonsPicker = props => {
  const {
    content,
    installedAddons,
    layout,
    handleAction
  } = props;
  if (!content) {
    return null;
  }
  function handleInstallClick(event) {
    const {
      message_id
    } = props;
    let {
      action,
      source_id
    } = content.tiles.data[event.currentTarget.value];
    if (action.type === "INSTALL_ADDON_FROM_URL") {
      if (!action.data) {
        return;
      }
    }
    handleAction(event, action);
    MultiStageUtils.sendActionTelemetry(message_id, source_id, "CLICK_BUTTON");
  }
  function handleAuthorClick(event, authorId) {
    event.stopPropagation();
    MultiStageUtils.handleUserAction({
      type: "OPEN_URL",
      data: {
        args: `https://addons.mozilla.org/firefox/user/${authorId}/`,
        where: "tab"
      }
    });
  }
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "addons-picker-container"
  }, content.tiles.data.map(({
    id,
    name: addonName,
    type,
    description,
    icon,
    author,
    install_label,
    install_complete_label
  }, index) => addonName ? /*#__PURE__*/external_React_default().createElement("div", {
    key: id,
    className: "addon-container"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "rtamo-icon"
  }, /*#__PURE__*/external_React_default().createElement("img", {
    className: `${type === "theme" ? "rtamo-theme-icon" : "brand-logo"}`,
    src: icon,
    role: "presentation",
    alt: ""
  })), layout === "split" ? /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-rows-container"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-row"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-author-details"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: addonName
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-title"
  })), author && /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-author"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: author.byLine
  }, /*#__PURE__*/external_React_default().createElement("span", {
    className: "addon-by-line"
  })), /*#__PURE__*/external_React_default().createElement("button", {
    href: "#",
    onClick: e => {
      handleAuthorClick(e, author.id);
    },
    className: "author-link"
  }, /*#__PURE__*/external_React_default().createElement("span", null, author.name)))), /*#__PURE__*/external_React_default().createElement(InstallButton, {
    key: id,
    addonId: id,
    handleAction: handleInstallClick,
    index: index,
    installedAddons: installedAddons,
    install_label: install_label,
    install_complete_label: install_complete_label
  })), /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-row"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: description
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-description"
  })))) : /*#__PURE__*/external_React_default().createElement((external_React_default()).Fragment, null, /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-details"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: addonName
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-title"
  })), /*#__PURE__*/external_React_default().createElement(Localized, {
    text: description
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "addon-description"
  }))), /*#__PURE__*/external_React_default().createElement(InstallButton, {
    key: id,
    addonId: id,
    handleAction: handleInstallClick,
    index: index,
    installedAddons: installedAddons,
    install_label: install_label,
    install_complete_label: install_complete_label
  }))) : null));
};
;// ./content-src/components/TileButton.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



const TileButton = props => {
  const {
    content,
    handleAction,
    inputName,
    inert
  } = props;
  const ref = (0,external_React_namespaceObject.useRef)(null);
  if (!content) {
    return null;
  }
  function onClick(event) {
    let mockEvent = {
      currentTarget: ref.current,
      source: event.target.id,
      action: content.action
    };
    handleAction(mockEvent);
  }
  return /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.label
  }, /*#__PURE__*/external_React_default().createElement("button", {
    id: `tile-button-${inputName}`,
    onClick: onClick,
    value: "tile_button",
    ref: ref,
    inert: inert ? "" : undefined,
    className: `${content.style} tile-button slim`
  }));
};
;// ./content-src/components/TileList.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




const TileList = props => {
  const {
    content
  } = props;
  if (!content) {
    return null;
  }
  const CONFIGURABLE_STYLES = ["background", "borderRadius", "color", "display", "height", "listStyle", "marginBlock", "marginBlockStart", "marginBlockEnd", "marginInline", "marginInlineStart", "paddingBlock", "paddingBlockStart", "paddingBlockEnd", "paddingInline", "paddingInlineStart", "paddingInlineEnd", "width"];
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "tile-list-container"
  }, content.items.map(({
    icon,
    text,
    style
  }, index) => /*#__PURE__*/external_React_default().createElement("div", {
    key: index,
    className: "tile-list-item",
    style: MultiStageUtils.getValidStyle(style, CONFIGURABLE_STYLES)
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "tile-list-icon-wrapper"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "tile-list-icon",
    style: MultiStageUtils.getValidStyle(icon, CONFIGURABLE_STYLES)
  })), /*#__PURE__*/external_React_default().createElement("div", {
    className: "tile-list-text"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: text
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "text body-text"
  }))))));
};
;// ./content-src/components/CarouselNav.jsx
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



// Matches --carousel-resize-duration, so the card finishes growing and
// arriving at the same moment.
const CAROUSEL_SCROLL_MS = 500;

/**
 * Centres the selected carousel card and reports which layout the row is in.
 * Belongs in the component that owns the row, since it needs the scroller and
 * every card element; the pill row only says which card to centre.
 */
function useCarouselScroll(activeId, isCarousel) {
  const cardRefs = (0,external_React_namespaceObject.useRef)(new Map());
  const scrollerRef = (0,external_React_namespaceObject.useRef)(null);
  const glidingRef = (0,external_React_namespaceObject.useRef)(false);
  const [isSmallLayout, setIsSmallLayout] = (0,external_React_namespaceObject.useState)(false);
  const registerCard = (0,external_React_namespaceObject.useCallback)((id, el) => {
    if (el) {
      cardRefs.current.set(id, el);
    } else {
      cardRefs.current.delete(id);
    }
  }, []);

  // The scroll position that centres a card. Measured such that
  // it holds regardless of text direction, padding or offset parent.
  const centredScrollLeft = (0,external_React_namespaceObject.useCallback)(id => {
    const card = cardRefs.current.get(id);
    const scroller = scrollerRef.current;
    if (!card || !scroller) {
      return null;
    }
    const cardRect = card.getBoundingClientRect();
    const rowRect = scroller.getBoundingClientRect();
    const offset = cardRect.left + cardRect.width / 2 - (rowRect.left + rowRect.width / 2);
    return {
      scroller,
      left: scroller.scrollLeft + offset
    };
  }, []);
  const settle = (0,external_React_namespaceObject.useCallback)(id => {
    const end = centredScrollLeft(id);
    end?.scroller.scrollTo({
      left: end.left,
      behavior: "auto"
    });
  }, [centredScrollLeft]);

  // Glide the selected card to the centre, re-measures the destination each
  // frame because the card is still growing. Progress comes from elapsed time
  // so the journey takes the same duration whatever its length or the display
  // refresh rate.
  (0,external_React_namespaceObject.useEffect)(() => {
    if (!isCarousel || !activeId) {
      return undefined;
    }
    let frame;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || !window.performance) {
      frame = window.requestAnimationFrame(() => settle(activeId));
      return () => window.cancelAnimationFrame(frame);
    }
    const start = window.performance.now();
    let easedBefore = 0;
    glidingRef.current = true;
    const step = now => {
      const elapsed = Math.max(0, now - start);
      const progress = Math.min(1, elapsed / CAROUSEL_SCROLL_MS);
      if (progress >= 1) {
        settle(activeId);
        glidingRef.current = false;
        return;
      }
      const target = centredScrollLeft(activeId);
      if (target) {
        const eased = 1 - Math.pow(1 - progress, 3);
        // Cover this frame's share of whatever distance is left.
        // Both follow the same curve, but this one still
        // converges if something else scrolls the row.
        const share = (eased - easedBefore) / (1 - easedBefore);
        easedBefore = eased;
        const current = target.scroller.scrollLeft;
        target.scroller.scrollTo({
          left: current + (target.left - current) * share,
          behavior: "auto"
        });
      }
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => {
      glidingRef.current = false;
      window.cancelAnimationFrame(frame);
    };
  }, [activeId, isCarousel, centredScrollLeft, settle]);
  (0,external_React_namespaceObject.useEffect)(() => {
    const scroller = scrollerRef.current;
    if (!isCarousel || !scroller || !activeId || !window.ResizeObserver) {
      return undefined;
    }
    let frame = 0;
    // Which layout the row is in is decided by a container query, read the
    // marker it sets rather than duplicating the breakpoint here.
    const readLayout = () => setIsSmallLayout(window.getComputedStyle(scroller).getPropertyValue("--carousel-layout").trim() === "small");
    readLayout();
    // Re-centre the card when the row is resized.
    // Initialize a observer to watch for size changes and ignore callbacks
    // that do not reflect an actual change.
    let {
      width,
      height
    } = scroller.getBoundingClientRect();
    const observer = new window.ResizeObserver(() => {
      readLayout();
      const box = scroller.getBoundingClientRect();
      if (glidingRef.current || box.width === width && box.height === height) {
        return;
      }
      ({
        width,
        height
      } = box);
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        settle(activeId);
        // Crossing the breakpoint restarts the card's size transition which causes the
        // centre keeps moving after this frame so settle again once it stops.
        const running = cardRefs.current.get(activeId)?.getAnimations?.() ?? [];
        if (running.length) {
          Promise.allSettled(running.map(anim => anim.finished)).then(() => settle(activeId));
        }
      });
    });
    observer.observe(scroller, {
      box: "border-box"
    });
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [activeId, isCarousel, settle]);
  return {
    scrollerRef,
    registerCard,
    isSmallLayout
  };
}
const CarouselNav = ({
  items = [],
  activeId,
  onSelect,
  navLabel,
  compact
}) => {
  const groupRef = (0,external_React_namespaceObject.useRef)(null);
  const onSelectRef = (0,external_React_namespaceObject.useRef)(onSelect);
  onSelectRef.current = onSelect;
  (0,external_React_namespaceObject.useEffect)(() => {
    const group = groupRef.current;
    if (!group) {
      return undefined;
    }
    const handleChange = () => onSelectRef.current?.(group.value);
    group.addEventListener("change", handleChange);
    return () => group.removeEventListener("change", handleChange);
  }, []);
  const pillItems = items.filter(item => item?.pill && item.id);
  if (pillItems.length < 2) {
    return null;
  }
  const labelProps = navLabel?.raw ? {
    "aria-label": navLabel.raw
  } : {
    "data-l10n-id": navLabel?.string_id ?? "onboarding-carousel-nav"
  };
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "carousel-nav"
  }, /*#__PURE__*/external_React_default().createElement("moz-segmented-control", _extends({
    ref: groupRef,
    value: activeId
  }, labelProps), pillItems.map(({
    id,
    pill
  }) => /*#__PURE__*/external_React_default().createElement("moz-segmented-control-item", {
    key: id,
    value: id,
    size: "small",
    label: pill.label?.raw,
    "data-l10n-id": pill.label?.string_id,
    iconsrc: compact ? undefined : pill.icon
  }))));
};
;// ./content-src/components/SingleSelect.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */









/**
 * A note shown under single select tiles when a tile with a `selectedNotice` is
 * selected.
 *
 * The live region wrapper is always rendered, even when the notice is hidden,
 * so that assistive technology announces the notice when it later appears.
 *
 * @param {object} [notice] the selected tile's `selectedNotice` config. `text`
 *   is a LinkParagraph text value: a Localized object, or an array of segments
 *   where a segment with an `href` renders as a link.
 * @param {Function} handleAction the screen's action handler
 */
const SelectedNotice = ({
  notice,
  handleAction
}) => /*#__PURE__*/external_React_default().createElement("div", {
  className: "single-select-notice-region",
  role: "status"
}, notice?.text ? /*#__PURE__*/external_React_default().createElement("div", {
  className: "single-select-notice"
}, /*#__PURE__*/external_React_default().createElement("div", {
  className: "single-select-notice-icon-wrapper"
}, /*#__PURE__*/external_React_default().createElement("img", {
  className: "single-select-notice-icon",
  src: notice.iconURL || "chrome://global/skin/icons/info-filled.svg",
  alt: "",
  role: "presentation"
})), /*#__PURE__*/external_React_default().createElement(LinkParagraph, {
  text_content: {
    text: notice.text
  },
  handleAction: handleAction
})) : null);

// This component was formerly "Themes" and continues to support theme
const SingleSelect = ({
  activeSingleSelectSelections = {},
  // This now holds all active selections keyed by `singleSelectId`
  activeTheme,
  content,
  handleAction,
  messageId,
  setActiveSingleSelectSelection,
  singleSelectId
}) => {
  const category = content.tiles?.category?.type || content.tiles?.type;
  const isSingleSelect = category === "single-select";
  const isCarousel = isSingleSelect && content.tiles?.layout === "carousel";
  const {
    scrollerRef,
    registerCard,
    isSmallLayout
  } = useCarouselScroll(activeSingleSelectSelections[singleSelectId], isCarousel);
  const handlePillSelect = id => {
    setActiveSingleSelectSelection(id, singleSelectId);
    MultiStageUtils.sendActionTelemetry(messageId, `carousel-pill-${id}`, "CLICK_BUTTON");
  };
  const autoTriggerAllowed = itemAction => {
    // Currently only enabled for sidebar experiment prefs
    const allowedActions = ["SET_PREF", "SET_SIDEBAR_CHAT_PROVIDER"];
    const allowedPrefs = ["sidebar.revamp", "sidebar.verticalTabs", "sidebar.visibility", "browser.ml.chat.provider", "browser.ml.chat.enabled", "browser.ml.chat.openSidebarOnProviderChange"];
    const checkAction = action => {
      if (!allowedActions.includes(action.type)) {
        return false;
      }
      if (action.type === "SET_PREF" && !allowedPrefs.includes(action.data?.pref.name)) {
        return false;
      }
      return true;
    };
    if (itemAction.type === "MULTI_ACTION") {
      // Only allow autoTrigger if all actions are allowed
      return !itemAction.data.actions.some(action => !checkAction(action));
    }
    return checkAction(itemAction);
  };

  // When screen renders for first time or user navigates back, update state to
  // check default option.
  (0,external_React_namespaceObject.useEffect)(() => {
    if (isSingleSelect && !activeSingleSelectSelections[singleSelectId] && content.tiles.selected !== "") {
      let newActiveSingleSelect = content.tiles?.selected || content.tiles?.data[0].id;
      setActiveSingleSelectSelection(newActiveSingleSelect, singleSelectId);
      let selectedTile = content.tiles?.data.find(opt => opt.id === newActiveSingleSelect);
      // If applicable, automatically trigger the action for the default
      // selected tile.
      if (isSingleSelect && content.tiles?.autoTrigger && autoTriggerAllowed(selectedTile?.action)) {
        handleAction({
          currentTarget: {
            value: selectedTile.id
          }
        });
      }
    }
  }, [activeSingleSelectSelections]); // eslint-disable-line react-hooks/exhaustive-deps

  const CONFIGURABLE_STYLES = ["background", "backgroundImage", "border", "borderRadius", "height", "marginBlock", "marginBlockStart", "marginBlockEnd", "marginInline", "paddingBlock", "paddingBlockStart", "paddingBlockEnd", "paddingInline", "paddingInlineStart", "paddingInlineEnd", "width", "fill"];
  const hasSelectedNotice = isSingleSelect && content.tiles?.data.some(tile => tile.selectedNotice);
  const selectedNotice = content.tiles?.data.find(tile => tile.id === activeSingleSelectSelections[singleSelectId])?.selectedNotice;
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: `tiles-single-select-container ${isCarousel ? "carousel" : ""}`
  }, isCarousel ? /*#__PURE__*/external_React_default().createElement(CarouselNav, {
    items: content.tiles?.data,
    activeId: activeSingleSelectSelections[singleSelectId],
    onSelect: handlePillSelect,
    navLabel: content.tiles?.pill_nav_label,
    compact: isSmallLayout
  }) : null, /*#__PURE__*/external_React_default().createElement("div", {
    className: "tiles-single-select-wrapper"
  }, /*#__PURE__*/external_React_default().createElement("fieldset", {
    className: `tiles-single-select-section ${category} ${isCarousel ? "carousel" : ""}`,
    ref: scrollerRef
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.tiles?.legend || content.tiles?.subtitle || content.subtitle
  }, /*#__PURE__*/external_React_default().createElement("legend", {
    className: "sr-only"
  })), content.tiles.data.map(({
    description,
    inert,
    icon,
    id,
    label = "",
    body = "",
    subtitle = "",
    theme,
    tooltip,
    type = "",
    flair,
    style,
    tilebutton
  }) => {
    const value = id || theme;
    let inputName = `select-item-${id}`;
    if (!isSingleSelect) {
      inputName = category === "theme" ? "theme" : id; // unique names per item are currently used in the wallpaper picker
    }
    const selected = theme && theme === activeTheme || isSingleSelect && activeSingleSelectSelections[singleSelectId] === value;
    const valOrObj = val => typeof val === "object" ? val : {};
    const iconStyle = MultiStageUtils.getValidStyle(icon, CONFIGURABLE_STYLES);
    if (icon?.darkModeBackground) {
      iconStyle["--single-select-icon-background"] = icon.background;
      iconStyle["--single-select-icon-background-dark"] = icon.darkModeBackground;
      delete iconStyle.background;
    }
    if (isCarousel && iconStyle) {
      iconStyle.backgroundSize = "100% 100%";
    }
    const handleClick = evt => {
      if (isSingleSelect) {
        setActiveSingleSelectSelection(value, singleSelectId); // Update selection for the specific component
      }
      handleAction(evt);
    };
    const handleKeyDown = evt => {
      if (evt.key === "Enter" || evt.keyCode === 13) {
        // Set target value to the input inside of the selected label
        evt.currentTarget.value = value;
        handleClick(evt);
      }
    };
    return /*#__PURE__*/external_React_default().createElement(Localized, {
      key: value + (isSingleSelect ? "" : label),
      text: valOrObj(tooltip)
    }, /*#__PURE__*/external_React_default().createElement("label", {
      className: `select-item ${type} ${selected ? " selected" : ""}`,
      ref: el => registerCard(value, el),
      onKeyDown: e => handleKeyDown(e),
      style: {
        ...MultiStageUtils.getValidStyle(style, CONFIGURABLE_STYLES),
        ...(icon?.width ? {
          minWidth: icon.width
        } : {})
      }
    }, flair ? /*#__PURE__*/external_React_default().createElement(Localized, {
      text: valOrObj(flair.text)
    }, /*#__PURE__*/external_React_default().createElement("span", {
      className: `flair ${flair.centered ? "centered" : ""} ${flair.spacer ? "spacer" : ""} ${type}`
    })) : "", /*#__PURE__*/external_React_default().createElement(Localized, {
      text: valOrObj(description)
    }, /*#__PURE__*/external_React_default().createElement("input", {
      type: "radio",
      value: value,
      name: isSingleSelect ? `select-item-${singleSelectId}` : inputName,
      checked: selected,
      className: "sr-only input",
      disabled: inert,
      onClick: e => handleClick(e)
    })), /*#__PURE__*/external_React_default().createElement("div", {
      className: `icon ${icon?.darkModeBackground ? " has-dark-background" : ""} ${selected ? " selected" : ""} ${value}`,
      style: iconStyle
    }), /*#__PURE__*/external_React_default().createElement(Localized, {
      text: label
    }, /*#__PURE__*/external_React_default().createElement("div", {
      className: "text label-text"
    })), body.items ? /*#__PURE__*/external_React_default().createElement(TileList, {
      content: body
    }) : /*#__PURE__*/external_React_default().createElement(Localized, {
      text: body
    }, /*#__PURE__*/external_React_default().createElement("div", {
      className: "text body-text"
    })), subtitle && selected ? /*#__PURE__*/external_React_default().createElement(Localized, {
      text: subtitle
    }, /*#__PURE__*/external_React_default().createElement("div", {
      className: "text subtitle-text"
    })) : "", tilebutton ? /*#__PURE__*/external_React_default().createElement(TileButton, {
      content: tilebutton,
      handleAction: handleAction,
      inputName: inputName,
      inert: isCarousel && !selected
    }) : ""));
  }))), hasSelectedNotice ? /*#__PURE__*/external_React_default().createElement(SelectedNotice, {
    notice: selectedNotice,
    handleAction: handleAction
  }) : null);
};
;// ./content-src/components/MobileDownloads.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




const MobileDownloads = props => {
  const {
    QR_code: QRCode
  } = props.data;
  const showEmailLink = props.data.email && window.AWSendToDeviceEmailsSupported();
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "mobile-downloads"
  }, QRCode ? /*#__PURE__*/external_React_default().createElement("img", {
    "data-l10n-id": QRCode.alt_text.string_id ? QRCode.alt_text.string_id : null,
    className: "qr-code-image",
    alt: typeof QRCode.alt_text === "string" ? QRCode.alt_text : "",
    src: QRCode.image_url,
    loading: MultiStageUtils.getLoadingStrategyFor(QRCode.image_url)
  }) : null, showEmailLink ? /*#__PURE__*/external_React_default().createElement("div", null, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: props.data.email.link_text
  }, /*#__PURE__*/external_React_default().createElement("button", {
    className: "email-link",
    value: "email_link",
    onClick: props.handleAction
  }))) : null);
};
;// ./content-src/components/MultiSelect.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




const MULTI_SELECT_STYLES = [...CONFIGURABLE_STYLES, "flexDirection", "flexWrap", "flexFlow", "flexGrow", "flexShrink", "justifyContent", "alignItems", "gap"];
const TILE_STYLES = ["marginBlock", "marginInline", "paddingBlock", "paddingInline"];

// Do not include styles applied at the content tile level
for (let i = MULTI_SELECT_STYLES.length - 1; i >= 0; i--) {
  if (TILE_STYLES.includes(MULTI_SELECT_STYLES[i])) {
    MULTI_SELECT_STYLES.splice(i, 1);
  }
}
const MULTI_SELECT_ICON_STYLES = [...CONFIGURABLE_STYLES, "width", "height", "background", "backgroundColor", "backgroundImage", "backgroundSize", "backgroundPosition", "backgroundRepeat", "backgroundOrigin", "backgroundClip", "border", "borderRadius", "appearance", "fill", "stroke", "outline", "outlineOffset", "boxShadow"];

/**
 * A note shown beneath a multi select item while that item is unchecked, used
 * to explain what the user gives up by leaving it unchecked.
 *
 * The live region wrapper is always rendered, even when the notice is hidden,
 * so that assistive technology announces the notice when it later appears.
 *
 * The notice is laid out as a full-width row beneath its item, so it is not
 * compatible with `multiSelectItemDesign: "picker"`, whose items are
 * pill-shaped chips.
 *
 * @param {object} notice the item's `uncheckedNotice` config
 * @param {boolean} isShown whether the notice content should be rendered
 */
const UncheckedNotice = ({
  notice,
  isShown
}) => {
  const {
    title,
    subtitle,
    iconURL
  } = notice;
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "multi-select-notice-region",
    role: "status"
  }, isShown ? /*#__PURE__*/external_React_default().createElement("div", {
    className: "multi-select-notice"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "multi-select-notice-icon",
    style: iconURL ? {
      backgroundImage: `url("${iconURL}")`
    } : null
  }), /*#__PURE__*/external_React_default().createElement("div", {
    className: "multi-select-notice-content"
  }, title ? /*#__PURE__*/external_React_default().createElement(Localized, {
    text: title
  }, /*#__PURE__*/external_React_default().createElement("p", {
    className: "multi-select-notice-title"
  })) : null, subtitle ? /*#__PURE__*/external_React_default().createElement(Localized, {
    text: subtitle
  }, /*#__PURE__*/external_React_default().createElement("p", {
    className: "multi-select-notice-subtitle"
  })) : null)) : null);
};
const MultiSelect = ({
  content,
  screenMultiSelects,
  setScreenMultiSelects,
  activeMultiSelect,
  setActiveMultiSelect,
  multiSelectId
}) => {
  const {
    data,
    multiSelectItemDesign
  } = content.tiles;
  const isPicker = multiSelectItemDesign === "picker";
  const refs = (0,external_React_namespaceObject.useRef)({});
  const handleChange = (0,external_React_namespaceObject.useCallback)(() => {
    const newActiveMultiSelect = [];
    Object.keys(refs.current).forEach(key => {
      if (refs.current[key]?.checked) {
        newActiveMultiSelect.push(key);
      }
    });
    setActiveMultiSelect(newActiveMultiSelect, multiSelectId);
  }, [setActiveMultiSelect, multiSelectId]);
  const items = (0,external_React_namespaceObject.useMemo)(() => {
    function getOrderedIds() {
      if (screenMultiSelects) {
        return screenMultiSelects;
      }
      let orderedIds = data.map(item => ({
        id: item.id,
        rank: item.randomize ? Math.random() : NaN
      })).sort((a, b) => b.rank - a.rank).map(({
        id
      }) => id);
      setScreenMultiSelects(orderedIds, multiSelectId);
      return orderedIds;
    }
    return getOrderedIds().map(id => data.find(item => item.id === id));
  }, [] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const containerStyle = (0,external_React_namespaceObject.useMemo)(() => MultiStageUtils.getTileStyle(content.tiles, MULTI_SELECT_STYLES), [content.tiles]);
  const PickerIcon = ({
    emoji,
    bgColor,
    isChecked
  }) => {
    return /*#__PURE__*/external_React_default().createElement("span", {
      className: `picker-icon ${isChecked ? "picker-checked" : ""}`,
      style: {
        ...(!isChecked && bgColor && {
          backgroundColor: bgColor
        })
      }
    }, !isChecked && emoji ? emoji : "");
  };

  // This handles interaction for when the user is clicking on or keyboard-interacting
  // with the container element when using the picker design. It is required
  // for appropriate accessibility.
  const handleCheckboxContainerInteraction = e => {
    if (!isPicker) {
      return;
    }
    if (e.type === "keydown") {
      // Prevent scroll on space presses
      if (e.key === " ") {
        e.preventDefault();
      }

      // Only handle space and enter keypresses
      if (e.key !== " " && e.key !== "Enter") {
        return;
      }
    }
    const container = e.currentTarget;
    // Manually flip the hidden checkbox since handleChange relies on it
    const checkbox = container.querySelector('input[type="checkbox"]');
    checkbox.checked = !checkbox.checked;

    // Manually call handleChange to update the multiselect state
    handleChange();
  };

  // When screen renders for first time, update state
  // with checkbox ids that has defaultvalue true
  (0,external_React_namespaceObject.useEffect)(() => {
    if (!activeMultiSelect) {
      let newActiveMultiSelect = [];
      items.forEach(({
        id,
        defaultValue
      }) => {
        if (defaultValue && id) {
          newActiveMultiSelect.push(id);
        }
      });
      setActiveMultiSelect(newActiveMultiSelect, multiSelectId);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return /*#__PURE__*/external_React_default().createElement("div", {
    className: `multi-select-container ${multiSelectItemDesign || ""}`,
    style: containerStyle,
    role: items.some(({
      type,
      group
    }) => type === "radio" && group) ? "radiogroup" : "group",
    "aria-labelledby": "multi-stage-multi-select-label"
  }, content.tiles.label ? /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.tiles.label
  }, /*#__PURE__*/external_React_default().createElement("h2", {
    id: "multi-stage-multi-select-label"
  })) : null, items.map(({
    id,
    label,
    description,
    icon,
    type = "checkbox",
    group,
    style,
    pickerEmoji,
    pickerEmojiBackgroundColor,
    uncheckedNotice
  }) => {
    const checkboxContainer = /*#__PURE__*/external_React_default().createElement("div", {
      key: id + label,
      className: "checkbox-container multi-select-item",
      style: MultiStageUtils.getValidStyle(style, MULTI_SELECT_STYLES),
      tabIndex: isPicker ? "0" : null,
      onClick: isPicker ? handleCheckboxContainerInteraction : null,
      onKeyDown: isPicker ? handleCheckboxContainerInteraction : null,
      role: isPicker ? "checkbox" : null,
      "aria-checked": isPicker ? activeMultiSelect?.includes(id) : null
    }, /*#__PURE__*/external_React_default().createElement("input", {
      type: type // checkbox or radio
      ,
      id: id,
      value: id,
      name: group,
      checked: activeMultiSelect?.includes(id),
      style: MultiStageUtils.getValidStyle(icon?.style, MULTI_SELECT_ICON_STYLES),
      onChange: handleChange,
      ref: el => refs.current[id] = el,
      "aria-describedby": description ? `${id}-description` : null,
      "aria-labelledby": description ? `${id}-label` : null,
      tabIndex: isPicker ? "-1" : "0"
    }), isPicker && /*#__PURE__*/external_React_default().createElement(PickerIcon, {
      emoji: pickerEmoji,
      bgColor: pickerEmojiBackgroundColor,
      isChecked: activeMultiSelect?.includes(id)
    }), label ? /*#__PURE__*/external_React_default().createElement(Localized, {
      text: label
    }, /*#__PURE__*/external_React_default().createElement("label", {
      id: `${id}-label`,
      htmlFor: id
    })) : null, description ? /*#__PURE__*/external_React_default().createElement(Localized, {
      text: description
    }, /*#__PURE__*/external_React_default().createElement("p", {
      id: `${id}-description`
    })) : null);
    if (!uncheckedNotice) {
      return checkboxContainer;
    }
    return /*#__PURE__*/external_React_default().createElement("div", {
      className: "multi-select-item-group",
      key: id + label
    }, checkboxContainer, /*#__PURE__*/external_React_default().createElement(UncheckedNotice, {
      notice: uncheckedNotice,
      isShown: !activeMultiSelect?.includes(id)
    }));
  }), content.tiles.footer ? /*#__PURE__*/external_React_default().createElement(Localized, {
    text: items.some(i => activeMultiSelect?.includes(i.id)) ? content.tiles.footer.checkedLabel : content.tiles.footer.unCheckAllLabel
  }, /*#__PURE__*/external_React_default().createElement("h2", {
    id: "multi-stage-multi-select-footer-label"
  })) : null);
};
;// ./content-src/components/TextAreaTile.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



const TextAreaTile_CONFIGURABLE_STYLES = ["color", "display", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "marginBlock", "marginInline", "paddingBlock", "paddingInline", "textAlign", "whiteSpace", "width", "border", "borderRadius", "minHeight", "minWidth"];
const TextAreaTile = ({
  content,
  textInputs,
  setTextInput,
  tileIndex
}) => {
  const {
    data
  } = content.tiles;
  const id = data.id || `tile-${tileIndex}`;
  const [isValid, setIsValid] = (0,external_React_namespaceObject.useState)(true);
  const [charCounter, setCharCounter] = (0,external_React_namespaceObject.useState)(data.character_limit || 0);
  const textInput = (0,external_React_namespaceObject.useMemo)(() => {
    if (textInputs) {
      return textInputs?.[id];
    }
    return null;
  }, [textInputs, id]);
  const handleChange = (0,external_React_namespaceObject.useCallback)(event => {
    let valid = isValid;
    if (data.character_limit) {
      setCharCounter(data.character_limit - event.target.value.length);
      valid = event.target.value.length <= data.character_limit;
    }
    setIsValid(valid);
    setTextInput({
      value: event.target.value,
      isValid: valid
    }, id);
  }, [isValid, data.character_limit, id, setTextInput]);
  (0,external_React_namespaceObject.useEffect)(() => {
    if (!textInput) {
      setTextInput({
        value: "",
        isValid: true
      }, id);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "textarea-container",
    style: MultiStageUtils.getValidStyle(data.container_style, TextAreaTile_CONFIGURABLE_STYLES, true)
  }, data.character_limit && /*#__PURE__*/external_React_default().createElement("div", {
    className: `textarea-char-counter ${isValid ? "" : "invalid"}`,
    style: MultiStageUtils.getValidStyle(data.char_counter_style, TextAreaTile_CONFIGURABLE_STYLES, true)
  }, charCounter), /*#__PURE__*/external_React_default().createElement("textarea", {
    name: id,
    className: `textarea-input ${isValid ? "" : "invalid"}`,
    rows: data.rows,
    cols: data.cols,
    onChange: handleChange,
    value: textInput?.value || "",
    placeholder: data.placeholder,
    style: MultiStageUtils.getValidStyle(data.textarea_style, TextAreaTile_CONFIGURABLE_STYLES, true)
  }));
};
;// ./content-src/components/EmbeddedMigrationWizard.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



/**
 * Embeds a migration wizard component within About:Welcome,
 * and passes configuration options from content to the migration-wizard element
 *
 * @param {function} handleAction - The action handler function that processes migration events
 * @param {object} content - The content object that contains tiles configuration
 * @param {object} content.tiles - The tiles configuration object
 * @param {object} content.tiles.migration_wizard_options - Configuration options for the migration wizard
 *   All options, including migration_wizard_options itself, are optional and have fallback values:
 *   - {boolean} force_show_import_all - Whether to force show import all option
 *   - {string} option_expander_title_string - Title string for the option expander
 *   - {boolean} hide_option_expander_subtitle - Whether or not to hide the option expander subtitle
 *   - {string} data_import_complete_success_string - Success message string after import completion
 *   - {string} selection_header_string - Header string for the selection section
 *   - {string} selection_subheader_string - Subheader string for the selection section
 *   - {boolean} hide_select_all - Whether to hide the select all option
 *   - {string} checkbox_margin_inline - Inline margin for checkboxes
 *   - {string} checkbox_margin_block - Block margin for checkboxes
 *   - {string} import_button_string - Text string for the import button
 *   - {string} import_button_class - CSS class for the import button
 *   - {string} header_font_size - Font size for the header
 *   - {string} header_font_weight - Font weight for the header
 *   - {string} header_margin_block - Block margin for the header
 *   - {string} subheader_font_size - Font size for the subheader
 *   - {string} subheader_font_weight - Font weight for the subheader
 *   - {string} subheader_margin_block - Block margin for the subheader
 */
const EmbeddedMigrationWizard = ({
  handleAction,
  content
}) => {
  const ref = (0,external_React_namespaceObject.useRef)();
  const options = content.tiles?.migration_wizard_options;
  (0,external_React_namespaceObject.useEffect)(() => {
    const handleBeginMigration = () => {
      handleAction({
        currentTarget: {
          value: "migrate_start"
        },
        source: "primary_button"
      });
    };
    const handleClose = () => {
      handleAction({
        currentTarget: {
          value: "migrate_close"
        }
      });
    };
    const {
      current
    } = ref;
    current?.addEventListener("MigrationWizard:BeginMigration", handleBeginMigration);
    current?.addEventListener("MigrationWizard:Close", handleClose);
    return () => {
      current?.removeEventListener("MigrationWizard:BeginMigration", handleBeginMigration);
      current?.removeEventListener("MigrationWizard:Close", handleClose);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return /*#__PURE__*/external_React_default().createElement("migration-wizard", {
    "in-aboutwelcome-bundle": "",
    "force-show-import-all": options?.force_show_import_all || "false",
    "auto-request-state": "",
    ref: ref,
    "option-expander-title-string": options?.option_expander_title_string,
    "hide-option-expander-subtitle": options?.hide_option_expander_subtitle || false,
    "data-import-complete-success-string": options?.data_import_complete_success_string || "",
    "selection-header-string": options?.selection_header_string || "",
    "selection-subheader-string": options?.selection_subheader_string || "",
    "hide-select-all": options?.hide_select_all || false,
    "checkbox-margin-inline": options?.checkbox_margin_inline || "",
    "checkbox-margin-block": options?.checkbox_margin_block || "",
    "import-button-string": options?.import_button_string || "",
    "import-button-class": options?.import_button_class || "",
    "header-font-size": options?.header_font_size || "",
    "header-font-weight": options?.header_font_weight || "",
    "header-margin-block": options?.header_margin_block || "",
    "subheader-font-size": options?.subheader_font_size || "",
    "subheader-font-weight": options?.subheader_font_weight || "",
    "subheader-margin-block": options?.subheader_margin_block || ""
  });
};
;// ./content-src/components/EmbeddedThemePicker.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */


const EmbeddedThemePicker = ({
  installSource
}) => {
  const themePickerRef = (0,external_React_namespaceObject.useRef)(null);
  (0,external_React_namespaceObject.useEffect)(() => {
    if (installSource !== "about:welcome") {
      return;
    }
    // The widget may not be upgraded from a plain element yet when this
    // mounts, so wait for its class definition before calling `shown()`.
    customElements.whenDefined("theme-picker").then(() => {
      themePickerRef.current?.shown();
    });
  }, [installSource]);
  return /*#__PURE__*/external_React_default().createElement("theme-picker", {
    ref: themePickerRef,
    installsource: installSource
  });
};
;// ./content-src/components/EmbeddedFxBackupOptIn.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */


const EmbeddedFxBackupOptIn = ({
  handleAction,
  isEncryptedBackup,
  options,
  messageId
}) => {
  const backupRef = (0,external_React_namespaceObject.useRef)(null);
  const {
    // hide_password_input means it is the file chooser screen
    hide_password_input,
    hide_secondary_button,
    file_path_label,
    turn_on_backup_header,
    create_password_label,
    turn_on_backup_confirm_btn_label,
    turn_on_backup_cancel_btn_label
  } = options || {};
  (0,external_React_namespaceObject.useEffect)(() => {
    const {
      current
    } = backupRef;
    const handleEnableScheduledBackups = () => {
      handleAction({
        currentTarget: {
          value: "tile_button"
        },
        action: {
          navigate: true
        },
        source: "backup_enabled"
      });
    };
    const handleAdvanceScreens = () => {
      handleAction({
        currentTarget: {
          value: "tile_button"
        },
        action: {
          navigate: true
        },
        source: "advance_screens"
      });
    };
    const handleStateUpdate = ({
      detail: {
        state
      }
    }) => {
      if (!current || !state) {
        return;
      }
      let {
        fileName,
        path,
        iconURL
      } = state.defaultParent;
      current.setAttribute("defaultlabel", fileName);
      current.setAttribute("defaultpath", path);
      current.setAttribute("defaulticonurl", iconURL);
      current.supportBaseLink = state.supportBaseLink;
    };
    current?.addEventListener("BackupUI:StateWasUpdated", handleStateUpdate);
    current?.addEventListener("BackupUI:EnableScheduledBackups", handleEnableScheduledBackups);
    current?.addEventListener("SpotlightOnboardingAdvanceScreens", handleAdvanceScreens);
    return () => {
      current?.removeEventListener("BackupUI:EnableScheduledBackups", handleEnableScheduledBackups);
      current?.removeEventListener("BackupUI:StateWasUpdated", handleStateUpdate);
      current?.removeEventListener("SpotlightOnboardingAdvanceScreens", handleAdvanceScreens);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return /*#__PURE__*/external_React_default().createElement("turn-on-scheduled-backups", {
    ref: backupRef,
    source: messageId,
    "hide-headers": "",
    "hide-password-input": !isEncryptedBackup || hide_password_input ? "" : undefined,
    "hide-secondary-button": !isEncryptedBackup || hide_secondary_button ? "" : undefined,
    "hide-file-path-chooser": isEncryptedBackup && !hide_password_input ? "" : undefined,
    "embedded-fx-backup-opt-in": "",
    "backup-is-encrypted": isEncryptedBackup ? "" : undefined,
    "file-path-label-l10n-id": file_path_label,
    "turn-on-backup-header-l10n-id": turn_on_backup_header,
    "create-password-label-l10n-id": create_password_label,
    "turn-on-backup-confirm-btn-l10n-id": turn_on_backup_confirm_btn_label,
    "turn-on-backup-cancel-btn-l10n-id": turn_on_backup_cancel_btn_label
  });
};
;// ./content-src/components/ActionChecklist.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




async function evaluateTargeting(targeting) {
  return await window.AWEvaluateAttributeTargeting(targeting);
}
const ActionChecklistItem = ({
  item,
  index,
  handleAction
}) => {
  const [actionTargeting, setActionTargeting] = (0,external_React_namespaceObject.useState)(true);
  (0,external_React_namespaceObject.useEffect)(() => {
    const setInitialTargetingValue = async () => {
      setActionTargeting(await evaluateTargeting(item.targeting));
    };
    setInitialTargetingValue();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function onButtonClick(event) {
    // Immediately set targeting to true to disable the button.
    // It will re-evaluate its targeting on the next load.
    setActionTargeting(true);
    handleAction(event);
  }
  return (
    /*#__PURE__*/
    // if actionTargeting is false, we want the button to be enabled
    // because it signifies that the action is not yet complete.
    // If it is true, the action has been completed, so we can disable the button.
    external_React_default().createElement("button", {
      id: item.id,
      value: index,
      key: item.id,
      disabled: actionTargeting,
      onClick: onButtonClick
    }, /*#__PURE__*/external_React_default().createElement("div", {
      className: "action-checklist-label-container"
    }, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: item.label
    }, /*#__PURE__*/external_React_default().createElement("span", null)), /*#__PURE__*/external_React_default().createElement("div", {
      className: "check-icon-container"
    }, actionTargeting ? /*#__PURE__*/external_React_default().createElement("div", {
      className: "check-filled"
    }) : /*#__PURE__*/external_React_default().createElement("div", {
      className: "action-arrow"
    }))))
  );
};
const ActionChecklistProgressBar = ({
  progress
}) => {
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "action-checklist-progress-bar-container"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "action-checklist-progress-bar"
  }, /*#__PURE__*/external_React_default().createElement("progress", {
    className: "sr-only",
    value: progress || 0,
    max: "100"
  }), /*#__PURE__*/external_React_default().createElement("div", {
    className: "indicator",
    role: "presentation",
    style: {
      "--action-checklist-progress-bar-progress": `${progress || 0}%`
    }
  })), /*#__PURE__*/external_React_default().createElement("span", {
    className: "action-checklist-progress-text"
  }, Math.round(progress || 0), "%"));
};
const ActionChecklist = ({
  content,
  message_id,
  handleAction
}) => {
  const tiles = content.tiles.data;
  const [progressValue, setProgressValue] = (0,external_React_namespaceObject.useState)(0);
  const [numberOfCompletedActions, setNumberOfCompletedActions] = (0,external_React_namespaceObject.useState)(0);
  const allComplete = !!tiles.length && numberOfCompletedActions === tiles.length;
  function determineProgressValue() {
    let newValue = numberOfCompletedActions / tiles.length * 100;
    setProgressValue(newValue);
  }

  // This instance of useEffect is to evaluate the targeting of each individual action
  // when the component is initially loaded so that we can accurately populate the progress bar.
  // We're doing the heavy lifting here once on load, and keeping the rest of the information
  // regarding how many actions are complete handy in state for quick access,
  // and a lesser performance hit.
  (0,external_React_namespaceObject.useEffect)(() => {
    let evaluateAllActionsTargeting = async () => {
      let completedActions = await Promise.all(tiles.map(async item => await evaluateTargeting(item.targeting)));
      let numCompletedActions = completedActions.filter(item => item).length;
      setNumberOfCompletedActions(numCompletedActions);
    };
    evaluateAllActionsTargeting();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // This instance of useEffect is to initially update the progress bar,
  // and to also update the progress bar each time an action is completed.
  (0,external_React_namespaceObject.useEffect)(() => {
    determineProgressValue();
  }, [numberOfCompletedActions]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleTileClick(event) {
    let {
      action,
      source_id
    } = content.tiles.data[event.currentTarget.value];
    let {
      type,
      data
    } = action;
    setNumberOfCompletedActions(numberOfCompletedActions + 1);
    MultiStageUtils.handleUserAction({
      type,
      data
    });
    MultiStageUtils.sendActionTelemetry(message_id, source_id, "CLICK_BUTTON");
  }
  function handleRemoveChecklistClick(event) {
    let {
      action,
      source_id
    } = content[event.currentTarget.value];
    handleAction({
      currentTarget: event.currentTarget,
      source: source_id
    }, action);
  }
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "action-checklist"
  }, /*#__PURE__*/external_React_default().createElement("hr", {
    className: "action-checklist-divider"
  }), content.action_checklist_subtitle && /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.action_checklist_subtitle
  }, /*#__PURE__*/external_React_default().createElement("p", {
    className: "action-checklist-subtitle"
  })), /*#__PURE__*/external_React_default().createElement(ActionChecklistProgressBar, {
    progress: progressValue
  }), /*#__PURE__*/external_React_default().createElement("div", {
    className: "action-checklist-items"
  }, tiles.map((item, index) => /*#__PURE__*/external_React_default().createElement(ActionChecklistItem, {
    key: item.id,
    index: index,
    item: item,
    handleAction: handleTileClick,
    showExternalLinkIcon: item.showExternalLinkIcon
  }))), allComplete && content.remove_checklist_button && /*#__PURE__*/external_React_default().createElement("button", {
    className: "action-checklist-complete-button",
    value: "remove_checklist_button",
    onClick: handleRemoveChecklistClick
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.remove_checklist_button.label
  }, /*#__PURE__*/external_React_default().createElement("span", null))));
};
;// ./content-src/components/EmbeddedBrowser.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */



const BROWSER_STYLES = ["height", "width", "border", "borderRadius", "flex", "margin", "padding"];
const EmbeddedBrowser = props => {
  // Conditionally render the component only if the environment supports XULElements (such as in Spotlight modals)
  return document.createXULElement && props.url ? /*#__PURE__*/external_React_default().createElement(EmbeddedBrowserInner, props) : null;
};
const EmbeddedBrowserInner = ({
  url,
  style
}) => {
  const ref = (0,external_React_namespaceObject.useRef)(null);
  const browserRef = (0,external_React_namespaceObject.useRef)(null);
  (0,external_React_namespaceObject.useEffect)(() => {
    if (!ref.current || browserRef.current) {
      return;
    }
    const browserEl = document.createXULElement("browser");
    const remoteType = window.AWPredictRemoteType({
      url
    });
    const attributes = [["disableglobalhistory", "true"], ["type", "content"], ["remote", "true"], ["maychangeremoteness", "true"], ["nodefaultsrc", "true"], ["remoteType", remoteType]];
    attributes.forEach(([attr, val]) => browserEl.setAttribute(attr, val));
    browserRef.current = browserEl;
    ref.current.appendChild(browserEl);
    // Initialize the browser element only once when the component mounts. The
    // empty dependency array ensures this effect runs only on the first render.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  (0,external_React_namespaceObject.useEffect)(() => {
    if (browserRef.current) {
      browserRef.current.fixupAndLoadURIString(url, {
        triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({})
      });
    }
  }, [url]);
  (0,external_React_namespaceObject.useEffect)(() => {
    if (browserRef.current && style) {
      const validStyles = MultiStageUtils.getValidStyle(style, BROWSER_STYLES);
      Object.keys(validStyles).forEach(key => {
        browserRef.current.style.setProperty(key, style[key]);
      });
    }
  }, [style]);
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "embedded-browser-container",
    ref: ref
  });
};
/* harmony default export */ const components_EmbeddedBrowser = (EmbeddedBrowser);
;// ./content-src/components/ConfirmationChecklist.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public * License, v. 2.0. If a copy of the MPL was not distributed with this file, * You can obtain one at http://mozilla.org/MPL/2.0/. */




const ConfirmationChecklist = props => {
  const {
    content,
    handleAction
  } = props;
  if (!content) {
    return null;
  }
  const CONFIGURABLE_STYLES = ["background", "borderRadius", "display", "height", "marginBlock", "marginBlockStart", "marginBlockEnd", "marginInline", "paddingBlock", "paddingBlockStart", "paddingBlockEnd", "paddingInline", "paddingInlineStart", "paddingInlineEnd", "width"];
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: `confirmation-checklist-section`
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: `confirmation-checklist-container`,
    style: MultiStageUtils.getValidStyle(content.style, CONFIGURABLE_STYLES)
  }, content.items.map(({
    icon,
    text,
    subtext,
    link_keys
  }, index) => /*#__PURE__*/external_React_default().createElement("div", {
    key: index,
    className: "confirmation-checklist-item"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "confirmation-checklist-icon-wrapper"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "confirmation-checklist-icon",
    style: MultiStageUtils.getValidStyle(icon, CONFIGURABLE_STYLES)
  }), /*#__PURE__*/external_React_default().createElement("div", {
    className: "confirmation-checklist-text"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: text
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "text body-text"
  })))), /*#__PURE__*/external_React_default().createElement("div", {
    className: "confirmation-checklist-subtext"
  }, /*#__PURE__*/external_React_default().createElement(LinkParagraph, {
    text_content: {
      text: subtext,
      link_keys
    },
    handleAction: handleAction
  }))))));
};
;// ./content-src/components/EmbeddedBackupRestore.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




const EmbeddedBackupRestore = ({
  handleAction,
  skipButton,
  layout
}) => {
  const [recoveryInProgress, setRecoveryInProgress] = (0,external_React_namespaceObject.useState)(false);
  const ref = (0,external_React_namespaceObject.useRef)(null);
  (0,external_React_namespaceObject.useEffect)(() => {
    const loadRestore = async () => {
      await window.AWFindBackupsInWellKnownLocations?.();
    };
    loadRestore();
    // Clear the pref used to target the restore screen so that users will not
    // automatically see it again the next time they visit about:welcome.
    MultiStageUtils.handleUserAction({
      type: "SET_PREF",
      data: {
        pref: {
          name: "showRestoreFromBackup",
          value: false
        }
      }
    });
  }, []);
  const onRecoveryProgressChange = (0,external_React_namespaceObject.useCallback)(e => {
    setRecoveryInProgress(e.detail.recoveryInProgress);
  }, []);
  (0,external_React_namespaceObject.useEffect)(() => {
    const backupRef = ref.current;
    if (backupRef.backupServiceState) {
      setRecoveryInProgress(backupRef.backupServiceState.recoveryInProgress);
    }
    backupRef.addEventListener("BackupUI:RecoveryProgress", onRecoveryProgressChange);
    return () => {
      backupRef.removeEventListener("BackupUI:RecoveryProgress", onRecoveryProgressChange);
    };
  }, [onRecoveryProgressChange]);
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "embedded-backup-restore-container"
  }, /*#__PURE__*/external_React_default().createElement("restore-from-backup", {
    aboutWelcomeEmbedded: "true",
    labelFontWeight: "600",
    layout: layout,
    ref: ref
  }), skipButton ? /*#__PURE__*/external_React_default().createElement("div", {
    className: "action-buttons"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "secondary-cta"
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: skipButton.label
  }, /*#__PURE__*/external_React_default().createElement("button", {
    id: "secondary_button",
    className: skipButton?.has_arrow_icon ? "secondary arrow-icon" : "secondary",
    value: "skip_button",
    disabled: recoveryInProgress,
    "aria-busy": recoveryInProgress || undefined,
    onClick: handleAction
  })))) : null);
};
;// ./content-src/components/PinnableSitesList.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */





// Per-item button states.
const IDLE = "idle";
const PENDING = "pending";
const PINNED = "pinned";
const PinnableSitesList = ({
  tile,
  messageId,
  handleAction,
  setPinnedSite
}) => {
  const items = tile?.data;
  const pinButtonLabel = tile?.pinButtonLabel;
  const alwaysShow = tile?.alwaysShowPinButton;
  const [itemStates, setItemStates] = (0,external_React_namespaceObject.useState)(() => Object.fromEntries((items ?? []).map(item => [item.id, IDLE])));
  if (!items?.length) {
    return null;
  }
  const setItemState = (id, state) => setItemStates(prev => ({
    ...prev,
    [id]: state
  }));
  const handlePin = async (event, item, position) => {
    setItemState(item.id, PENDING);
    const result = await handleAction(event, {
      type: "PIN_TASKBAR_TAB",
      needsAwait: true,
      data: {
        url: item.url,
        name: item.name,
        iconUrl: item.iconUrl
      }
    });
    let pinResultLabel;
    if (result === true) {
      pinResultLabel = "success";
    } else if (result === null) {
      pinResultLabel = "already_pinned";
    } else {
      pinResultLabel = "failure";
    }
    MultiStageUtils.sendActionTelemetry(messageId, item.id, "PIN_SITE", {
      result: pinResultLabel,
      position,
      personalized: !!item.personalized
    });

    // Re-enable the button only on explicit failure so the user can retry.
    setItemState(item.id, result === false ? IDLE : PINNED);

    // Latch the screen as having at least one pinned site so a gated primary
    // button can enable. A failure leaves the latch untouched.
    if (result !== false) {
      setPinnedSite?.();
    }
  };
  return /*#__PURE__*/external_React_default().createElement("ul", {
    className: `pinnable-sites-list${alwaysShow ? " always-visible" : ""}`
  }, items.map((item, index) => {
    const nameId = `pinnable-site-name-${item.id}`;
    const state = itemStates[item.id] ?? IDLE;
    const isPendingOrPinned = state === PENDING || state === PINNED;
    return /*#__PURE__*/external_React_default().createElement("li", {
      key: item.id,
      className: "pinnable-sites-item"
    }, /*#__PURE__*/external_React_default().createElement("img", {
      className: "pinnable-sites-icon",
      src: item.iconUrl,
      alt: ""
    }), /*#__PURE__*/external_React_default().createElement("div", {
      className: "pinnable-sites-text"
    }, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: item.title ?? item.name
    }, /*#__PURE__*/external_React_default().createElement("span", {
      id: nameId,
      className: "pinnable-sites-name"
    })), item.description && /*#__PURE__*/external_React_default().createElement(Localized, {
      text: item.description
    }, /*#__PURE__*/external_React_default().createElement("span", {
      className: "pinnable-sites-description"
    }))), /*#__PURE__*/external_React_default().createElement("button", {
      className: "pinnable-sites-pin-button primary",
      value: item.id,
      disabled: isPendingOrPinned,
      onClick: e => handlePin(e, item, index + 1),
      "aria-describedby": nameId
    }, pinButtonLabel && /*#__PURE__*/external_React_default().createElement(Localized, {
      text: pinButtonLabel
    }, /*#__PURE__*/external_React_default().createElement("span", null))));
  }));
};
;// ./content-src/components/ContentToggle.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



const ContentToggle = ({
  content,
  toggled,
  onToggle
}) => {
  const {
    data
  } = content.tiles;
  const onChange = external_React_default().useCallback(e => onToggle?.(e.target.checked), [onToggle]);
  if (!data.visible) {
    return null;
  }
  return /*#__PURE__*/external_React_default().createElement("label", {
    className: "content-toggle-label"
  }, /*#__PURE__*/external_React_default().createElement("input", {
    type: "checkbox",
    checked: toggled,
    onChange: onChange
  }), /*#__PURE__*/external_React_default().createElement(Localized, {
    text: data.label
  }, /*#__PURE__*/external_React_default().createElement("span", null)));
};
;// ./content-src/components/TextBoxTile.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */



const TEXTBOX_STYLES = ["backgroundColor", "maxHeight"];
const TextBoxTile = ({
  content,
  contentToggled
}) => {
  const {
    data
  } = content.tiles;
  const activeContent = contentToggled ? data.content : data.alternateContent;
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "textbox-container"
  }, /*#__PURE__*/external_React_default().createElement("div", {
    className: "textbox-input",
    style: MultiStageUtils.getValidStyle(data.style, TEXTBOX_STYLES)
  }, activeContent ?? ""));
};
;// ./content-src/components/ContentTiles.jsx
function ContentTiles_extends() { return ContentTiles_extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, ContentTiles_extends.apply(null, arguments); }
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




















const HEADER_STYLES = ["backgroundColor", "border", "padding", "margin", "width", "height"];
const ContentTiles_TILE_STYLES = ["border", "borderRadius", "marginBlock", "marginInline", "paddingBlock", "paddingInline"];
const CONTAINER_STYLES = ["padding", "margin", "marginBlock", "marginInline", "paddingBlock", "paddingInline", "flexDirection", "flexWrap", "flexFlow", "flexGrow", "flexShrink", "justifyContent", "alignItems", "gap"];

/**
 * @param {object|object[]} tiles - The tiles of the screen being shown.
 * @returns {object} Impression context, if any.
 */
function getTileImpressionContext(tiles) {
  const pinnableSites = (Array.isArray(tiles) ? tiles : [tiles]).find(tile => tile?.type === "pinnable_sites" && Array.isArray(tile.data));
  if (!pinnableSites) {
    return {};
  }
  return {
    total_sites: pinnableSites.data.length,
    personalized_sites: pinnableSites.data.filter(item => item?.personalized).length
  };
}
const ContentTiles = props => {
  const {
    content
  } = props;
  const [expandedTileIndex, setExpandedTileIndex] = (0,external_React_namespaceObject.useState)(null);
  // State for header that toggles showing and hiding all tiles, if applicable
  const [tilesHeaderExpanded, setTilesHeaderExpanded] = (0,external_React_namespaceObject.useState)(false);
  const {
    tiles
  } = content;
  if (!tiles) {
    return null;
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks
  (0,external_React_namespaceObject.useEffect)(() => {
    // Run once when ContentTiles mounts to prefill activeMultiSelect
    if (!props.activeMultiSelect) {
      const tilesArray = Array.isArray(tiles) ? tiles : [tiles];
      tilesArray.forEach((tile, index) => {
        if (tile.type !== "multiselect" || !tile.data) {
          return;
        }
        const multiSelectId = `tile-${index}`;
        const newActiveMultiSelect = [];
        tile.data.forEach(({
          id,
          defaultValue
        }) => {
          if (defaultValue && id) {
            newActiveMultiSelect.push(id);
          }
        });
        if (newActiveMultiSelect.length) {
          props.setActiveMultiSelect(newActiveMultiSelect, multiSelectId);
        }
      });
    }
  }, [tiles]); // eslint-disable-line react-hooks/exhaustive-deps

  (0,external_React_namespaceObject.useEffect)(() => {
    /**
     * In Spotlight dialogs, the VO cursor can move without changing DOM focus.
     * When a user lands on content tiles, or a tile re-renders, DOM focus often
     * stays on or "snaps back" to the dialog’s first tabbable control by
     * SubDialog’s focus enforcement. Pressing Space/Enter then activates that
     * outside control instead of the VO target.
     *
     * To address this, we remember the last real DOM-focused element inside
     * #content-tiles-container. If focus jumps outside tiles without a recent
     * tab, such as with a VO focus move, restore focus to that element on the
     * next rAF. Tab navigation is unaffected.
     */
    const page = document.querySelector("#multi-stage-message-root.onboardingContainer[data-page]")?.dataset.page || document.location.href;
    if (page !== "spotlight") {
      return () => {};
    }
    const tilesEl = document.getElementById("content-tiles-container");
    const dialog = tilesEl?.closest('main[role="alertdialog"]') || null;
    if (!tilesEl || !dialog) {
      return () => {};
    }

    // We use 250ms to tell “intentional tab navigation” from a programmatic
    // snap. It’s long enough to cover a human Tab press (and a quick double-tab
    // / key repeat), but short enough that we don’t delay correcting unintended
    // focus jumps.
    const TAB_GRACE_WINDOW_MS = 250;
    let lastTilesEl = null;
    let lastTabAt = 0;
    let restoring = false;
    let tabFromTiles = false;
    function onKeyDown(e) {
      if (e.key === "Tab") {
        lastTabAt = performance.now();
        if (tilesEl.contains(document.activeElement)) {
          tabFromTiles = true;
        }
      }
    }
    function onFocusIn(event) {
      const {
        target
      } = event;

      // Track true DOM focus inside tiles.
      if (tilesEl.contains(target)) {
        lastTilesEl = target;
        // Reset when focus enters tiles
        tabFromTiles = false;
        return;
      }

      // If focus left tiles without a recent tab, treat as a programmatic snap.
      const tabRecently = performance.now() - lastTabAt < TAB_GRACE_WINDOW_MS;
      if (tabRecently || !lastTilesEl || !document.contains(lastTilesEl) || restoring) {
        tabFromTiles = false;
        return;
      }

      // If tab was pressed while in tiles and focus moved to action buttons, don't restore focus for the intended keyboard navigation
      const actionButtons = dialog.querySelector(".action-buttons");
      if (actionButtons?.contains(target) && tabFromTiles) {
        tabFromTiles = false;
        return;
      }

      // Restore immediately (before paint) to avoid visible flicker.
      restoring = true;
      try {
        lastTilesEl.focus({
          preventScroll: true
        });
      } finally {
        restoring = false;
      }
    }

    // Preempt other dialog handlers.
    dialog.addEventListener("keydown", onKeyDown, true);
    dialog.addEventListener("focusin", onFocusIn, true);
    return () => {
      dialog.removeEventListener("keydown", onKeyDown, true);
      dialog.removeEventListener("focusin", onFocusIn, true);
    };
  }, []);
  const toggleTile = (index, tile) => {
    const tileId = `${tile.type}${tile.id ? "_" : ""}${tile.id ?? ""}_header`;
    MultiStageUtils.sendActionTelemetry(props.messageId, tileId, "CLICK_BUTTON");
    if (tile.type === "link" && tile.action) {
      props.handleAction({
        currentTarget: {
          value: tileId
        }
      }, tile.action);
    } else {
      setExpandedTileIndex(prevIndex => prevIndex === index ? null : index);
    }
  };
  const toggleTiles = () => {
    setTilesHeaderExpanded(prev => !prev);
    MultiStageUtils.sendActionTelemetry(props.messageId, "content_tiles_header", "CLICK_BUTTON");
  };
  function getTileMultiSelects(screenMultiSelects, index) {
    return screenMultiSelects?.[`tile-${index}`];
  }
  function getTileActiveMultiSelect(activeMultiSelect, index) {
    return activeMultiSelect?.[`tile-${index}`];
  }
  const renderContentTile = (tile, index = 0) => {
    const isExpanded = expandedTileIndex === index;
    const {
      header,
      title,
      subtitle
    } = tile;
    const tileHeaderProps = tile.type === "link" ? {
      role: "link"
    } : {
      "aria-expanded": isExpanded,
      "aria-controls": `tile-content-${index}`
    };
    const headerTitle = tile.type === "textbox" && props.contentToggleChecked === false ? header?.alternateTitle ?? header?.title : header?.title;
    return /*#__PURE__*/external_React_default().createElement("div", {
      key: index,
      className: `content-tile ${header ? "has-header" : ""}`,
      style: MultiStageUtils.getTileStyle(tile, ContentTiles_TILE_STYLES)
    }, header?.title && /*#__PURE__*/external_React_default().createElement("button", ContentTiles_extends({
      className: `tile-header secondary${header.linkStyle ? " link-style" : ""}`,
      onClick: () => toggleTile(index, tile)
    }, tileHeaderProps, {
      style: MultiStageUtils.getValidStyle(header.style, HEADER_STYLES)
    }), /*#__PURE__*/external_React_default().createElement("div", {
      className: "header-text-container"
    }, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: headerTitle
    }, /*#__PURE__*/external_React_default().createElement("span", {
      className: "header-title"
    })), header.subtitle && /*#__PURE__*/external_React_default().createElement(Localized, {
      text: header.subtitle
    }, /*#__PURE__*/external_React_default().createElement("span", {
      className: "header-subtitle"
    }))), /*#__PURE__*/external_React_default().createElement("div", {
      className: tile.type === "link" ? "external-link-icon" : "arrow-icon"
    })), (title || subtitle) && /*#__PURE__*/external_React_default().createElement("div", {
      className: "tile-title-container",
      id: `tile-title-container-${index}`
    }, title && /*#__PURE__*/external_React_default().createElement(Localized, {
      text: title
    }, /*#__PURE__*/external_React_default().createElement("h1", {
      className: "tile-title",
      id: `content-tile-title-${index}`
    })), subtitle && /*#__PURE__*/external_React_default().createElement(Localized, {
      text: subtitle
    }, /*#__PURE__*/external_React_default().createElement("p", {
      className: "tile-subtitle"
    }))), tile.type !== "link" && (isExpanded || !header) ? /*#__PURE__*/external_React_default().createElement("div", {
      className: "tile-content",
      id: `tile-content-${index}`
    }, tile.type === "addons-picker" && tile.data && /*#__PURE__*/external_React_default().createElement(AddonsPicker, {
      content: {
        tiles: tile
      },
      installedAddons: props.installedAddons,
      message_id: props.messageId,
      handleAction: props.handleAction,
      layout: content.position
    }), ["theme", "single-select"].includes(tile.type) && tile.data && /*#__PURE__*/external_React_default().createElement(SingleSelect, {
      content: {
        tiles: tile
      },
      activeTheme: props.activeTheme,
      handleAction: props.handleAction,
      activeSingleSelectSelections: props.activeSingleSelectSelections,
      setActiveSingleSelectSelection: props.setActiveSingleSelectSelection,
      singleSelectId: `single-select-${index}`,
      messageId: props.messageId
    }), tile.type === "mobile_downloads" && tile.data && /*#__PURE__*/external_React_default().createElement(MobileDownloads, {
      data: tile.data,
      handleAction: props.handleAction
    }), tile.type === "multiselect" && tile.data && /*#__PURE__*/external_React_default().createElement(MultiSelect, {
      content: {
        tiles: tile
      },
      screenMultiSelects: getTileMultiSelects(props.screenMultiSelects, index),
      setScreenMultiSelects: props.setScreenMultiSelects,
      activeMultiSelect: getTileActiveMultiSelect(props.activeMultiSelect, index),
      setActiveMultiSelect: props.setActiveMultiSelect,
      multiSelectId: `tile-${index}`
    }), tile.type === "textarea" && tile.data && /*#__PURE__*/external_React_default().createElement(TextAreaTile, {
      content: {
        tiles: tile
      },
      textInputs: props.textInputs,
      setTextInput: props.setTextInput,
      tileIndex: index
    }), tile.type === "migration-wizard" && /*#__PURE__*/external_React_default().createElement(EmbeddedMigrationWizard, {
      handleAction: props.handleAction,
      content: {
        tiles: tile
      }
    }), tile.type === "theme-picker" && /*#__PURE__*/external_React_default().createElement(EmbeddedThemePicker, {
      handleAction: props.handleAction,
      installSource: tile.data?.installSource
    }), tile.type === "action_checklist" && tile.data && /*#__PURE__*/external_React_default().createElement(ActionChecklist, {
      content: content,
      message_id: props.messageId,
      handleAction: props.handleAction
    }), tile.type === "embedded_browser" && tile.data?.url && /*#__PURE__*/external_React_default().createElement(EmbeddedBrowser, {
      url: tile.data.url,
      style: tile.data.style
    }), tile.type === "backup_restore" && /*#__PURE__*/external_React_default().createElement(EmbeddedBackupRestore, {
      handleAction: props.handleAction,
      content: {
        tiles: tile
      },
      skipButton: props.content.skip_button,
      layout: content.position
    }), tile.type === "fx_backup_file_path" && /*#__PURE__*/external_React_default().createElement(EmbeddedFxBackupOptIn, {
      handleAction: props.handleAction,
      isEncryptedBackup: content.isEncryptedBackup,
      options: tile.options,
      messageId: props.messageId
    }), tile.type === "fx_backup_password" && /*#__PURE__*/external_React_default().createElement(EmbeddedFxBackupOptIn, {
      handleAction: props.handleAction,
      isEncryptedBackup: content.isEncryptedBackup,
      options: tile.options,
      messageId: props.messageId
    }), tile.type === "confirmation-checklist" && tile.data && /*#__PURE__*/external_React_default().createElement(ConfirmationChecklist, {
      content: tile.data,
      handleAction: props.handleAction
    }), tile.type === "pinnable_sites" && tile.data && /*#__PURE__*/external_React_default().createElement(PinnableSitesList, {
      tile: tile,
      messageId: props.messageId,
      handleAction: props.handleAction,
      setPinnedSite: props.setPinnedSite
    }), tile.type === "content-toggle" && tile.data && /*#__PURE__*/external_React_default().createElement(ContentToggle, {
      content: {
        tiles: tile
      },
      toggled: props.contentToggleChecked,
      onToggle: props.setContentToggleChecked
    }), tile.type === "textbox" && tile.data && /*#__PURE__*/external_React_default().createElement(TextBoxTile, {
      content: {
        tiles: tile
      },
      contentToggled: props.contentToggleChecked
    }), tile.type === "text" && tile.text && /*#__PURE__*/external_React_default().createElement(LinkParagraph, {
      text_content: tile,
      handleAction: props.handleAction
    })) : null);
  };
  const renderContentTiles = () => {
    if (Array.isArray(tiles)) {
      const containerStyle = content?.tiles_container?.style;
      return /*#__PURE__*/external_React_default().createElement("div", {
        id: "content-tiles-container",
        style: MultiStageUtils.getValidStyle(containerStyle, CONTAINER_STYLES)
      }, tiles.map((tile, index) => renderContentTile(tile, index)));
    }
    // If tiles is not an array render the tile alone without a container
    return renderContentTile(tiles, 0);
  };
  if (content.tiles_header) {
    return /*#__PURE__*/external_React_default().createElement((external_React_default()).Fragment, null, /*#__PURE__*/external_React_default().createElement("button", {
      className: "content-tiles-header secondary",
      onClick: toggleTiles,
      "aria-expanded": tilesHeaderExpanded,
      "aria-controls": `content-tiles-container`
    }, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: content.tiles_header.title
    }, /*#__PURE__*/external_React_default().createElement("span", {
      className: "header-title"
    })), /*#__PURE__*/external_React_default().createElement("div", {
      className: "arrow-icon"
    })), tilesHeaderExpanded && renderContentTiles());
  }
  return renderContentTiles(tiles);
};
;// ./content-src/components/MultiStageProtonScreen.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */















const DEFAULT_AUTO_ADVANCE_MS = 20000;
const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const CORNER_IMAGE_POSITIONS = new Set(["bottom-left", "bottom-right", "top-left", "top-right"]);
const DEFAULT_CORNER_IMAGE_POSITION = "bottom-right";
const CORNER_IMAGE_ENTRANCE_ANIMATIONS = new Set(["none", "fade", "slide-block", "slide-inline", "slide-corner", "zoom"]);
const DEFAULT_CORNER_IMAGE_ENTRANCE_ANIMATION = "none";
// Direction-relative aliases for the positions above, mapped to [ltr, rtl] so
// that `*-end` follows the reading direction the way inset-inline-end would.
const CORNER_IMAGE_LOGICAL_POSITIONS = new Map([["bottom-start", ["bottom-left", "bottom-right"]], ["bottom-end", ["bottom-right", "bottom-left"]], ["top-start", ["top-left", "top-right"]], ["top-end", ["top-right", "top-left"]]]);

/**
 * Resolves a corner_image position to one of CORNER_IMAGE_POSITIONS, so the
 * rendered class is always a physical corner. Unsupported values fall back
 * to bottom-right.
 */
function resolveCornerImagePosition(position) {
  const logical = CORNER_IMAGE_LOGICAL_POSITIONS.get(position);
  if (logical) {
    const isRTL = typeof document !== "undefined" && document.documentElement.matches(":dir(rtl)");
    return logical[isRTL ? 1 : 0];
  }
  return CORNER_IMAGE_POSITIONS.has(position) ? position : DEFAULT_CORNER_IMAGE_POSITION;
}

/**
 * Applies an image's `rtl` overrides when the document is right-to-left.
 */
function resolveDirectionalImage(image) {
  const isRTL = typeof document !== "undefined" && document.documentElement.matches(":dir(rtl)");
  return isRTL && image?.rtl ? {
    ...image,
    ...image.rtl
  } : image;
}

/**
 * Dismisses the message once the screen has been shown for `autoDismiss.after`
 * milliseconds. The countdown only runs while the page is visible and restarts
 * when it becomes visible again, so the screen can't time out while invisible
 * in the background.
 */
function useAutoDismiss(autoDismiss, messageId) {
  const after = autoDismiss?.after;
  (0,external_React_namespaceObject.useEffect)(() => {
    if (!Number.isFinite(after) || after < 0 || after > MAX_TIMEOUT_MS) {
      return undefined;
    }
    let timer = null;
    let dismissed = false;
    const dismiss = () => {
      dismissed = true;
      MultiStageUtils.sendActionTelemetry(messageId, "auto_dismiss", "AUTO_DISMISS");
      window.AWFinish();
    };
    const restartCountdown = () => {
      clearTimeout(timer);
      timer = !dismissed && document.visibilityState === "visible" ? setTimeout(dismiss, after) : null;
    };
    restartCountdown();
    document.addEventListener("visibilitychange", restartCountdown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", restartCountdown);
    };
  }, [after, messageId]);
}
const MultiStageProtonScreen = props => {
  const {
    autoAdvance,
    advanceOnExperimentLoad,
    handleAction,
    messageId,
    navigate,
    order
  } = props;
  useAutoDismiss(props.autoDismiss, messageId);
  (0,external_React_namespaceObject.useEffect)(() => {
    if (!autoAdvance && !advanceOnExperimentLoad) {
      return () => {};
    }
    if (autoAdvance) {
      const value = autoAdvance?.actionEl ?? autoAdvance;
      const timeout = autoAdvance?.actionTimeMS ?? DEFAULT_AUTO_ADVANCE_MS;
      const timer = setTimeout(() => {
        handleAction({
          currentTarget: {
            value
          },
          name: "AUTO_ADVANCE"
        });
      }, timeout);
      return () => clearTimeout(timer);
    }

    // If not doing a standard auto advance, handle auto advancing when experiments load.

    // Defaults for when advance_on_experiment_load is true.
    const minMsDefault = 3000;
    const maxMsDefault = 8000;
    let minMs = advanceOnExperimentLoad?.minDisplayMs ?? minMsDefault;
    let maxMs = advanceOnExperimentLoad?.maxDisplayMs ?? maxMsDefault;

    // Ensure max >= min.
    if (maxMs < minMs) {
      maxMs = minMs;
    }
    const startTime = performance.now();
    let cancelled = false;
    let advanced = false;
    let minDone = false;
    let experimentsDone = false;
    let nimbusResult = null;
    let maxTimeoutFired = false;
    const doAdvance = () => {
      if (cancelled || advanced) {
        return;
      }
      advanced = true;
      const screen_duration = Math.round(performance.now() - startTime);
      let reason;
      if (maxTimeoutFired) {
        reason = "max_display_timeout";
      } else if (nimbusResult === "error") {
        reason = "nimbus_error";
      } else if (nimbusResult === "timeout") {
        reason = "nimbus_timeout";
      } else {
        reason = "nimbus_ready";
      }
      MultiStageUtils.sendActionTelemetry(messageId, "advance_on_experiment_load", "SPLASH_DISMISSED", {
        reason,
        screen_duration
      });
      navigate(false);
    };
    const maybeAdvance = () => {
      if (minDone && experimentsDone) {
        doAdvance();
      }
    };
    const minTimerId = window.setTimeout(() => {
      minDone = true;
      maybeAdvance();
    }, minMs);
    const maxTimerId = window.setTimeout(() => {
      maxTimeoutFired = true;
      doAdvance();
    }, maxMs);

    // Use an IIFE to keep the effect itself synchronous
    (async () => {
      try {
        if (typeof window.AWWaitForNimbus === "function") {
          nimbusResult = await window.AWWaitForNimbus();
        }
        // If AWWaitForNimbus is missing, treat as "done" immediately.
      } catch (e) {} finally {
        experimentsDone = true;
        maybeAdvance();
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(minTimerId);
      window.clearTimeout(maxTimerId);
    };
  }, [autoAdvance, advanceOnExperimentLoad, handleAction, messageId, order, navigate]);

  // Set narrow on an outer element to allow for use of SCSS outer selector and
  // consolidation of styles for small screen widths with those for messages
  // configured to always be narrow
  if (props.content.narrow) {
    document.querySelector("#multi-stage-message-root")?.setAttribute("narrow", "");
  } else {
    // Clear narrow attribute in case it was set by a previous screen
    document.querySelector("#multi-stage-message-root")?.removeAttribute("narrow");
  }
  function useMediaQuery(query) {
    const [doesMatch, setDoesMatch] = (0,external_React_namespaceObject.useState)(() => window.matchMedia(query).matches);
    (0,external_React_namespaceObject.useEffect)(() => {
      const mediaQueryList = window.matchMedia(query);
      const onChange = event => setDoesMatch(event.matches);
      mediaQueryList.addEventListener("change", onChange);
      return () => mediaQueryList.removeEventListener("change", onChange);
    }, [query]);
    return doesMatch;
  }
  const isWideScreen = useMediaQuery("(min-width: 800px)");
  return /*#__PURE__*/external_React_default().createElement(ProtonScreen, {
    content: props.content,
    id: props.id,
    order: props.order,
    activeTheme: props.activeTheme,
    activeThemeId: props.activeThemeId,
    installedAddons: props.installedAddons,
    screenMultiSelects: props.screenMultiSelects,
    setScreenMultiSelects: props.setScreenMultiSelects,
    activeMultiSelect: props.activeMultiSelect,
    setActiveMultiSelect: props.setActiveMultiSelect,
    activeSingleSelectSelections: props.activeSingleSelectSelections,
    setActiveSingleSelectSelection: props.setActiveSingleSelectSelection,
    textInputs: props.textInputs,
    setTextInput: props.setTextInput,
    pinnedSites: props.pinnedSites,
    setPinnedSite: props.setPinnedSite,
    contentToggleChecked: props.contentToggleChecked,
    setContentToggleChecked: props.setContentToggleChecked,
    totalNumberOfScreens: props.totalNumberOfScreens,
    handleAction: props.handleAction,
    isFirstScreen: props.isFirstScreen,
    isLastScreen: props.isLastScreen,
    isSingleScreen: props.isSingleScreen,
    previousOrder: props.previousOrder,
    autoAdvance: props.autoAdvance,
    advanceOnExperimentLoad: props.advanceOnExperimentLoad,
    navigate: props.navigate,
    isRtamo: props.isRtamo,
    addonId: props.addonId,
    addonType: props.addonType,
    addonName: props.addonName,
    addonURL: props.addonURL,
    addonIconURL: props.addonIconURL,
    themeScreenshots: props.themeScreenshots,
    messageId: props.messageId,
    negotiatedLanguage: props.negotiatedLanguage,
    langPackInstallPhase: props.langPackInstallPhase,
    forceHideStepsIndicator: props.forceHideStepsIndicator,
    ariaRole: props.ariaRole,
    aboveButtonStepsIndicator: props.aboveButtonStepsIndicator,
    requireAction: props.requireAction,
    isWideScreen: isWideScreen,
    animationsPaused: props.animationsPaused,
    toggleAnimationsPaused: props.toggleAnimationsPaused
  });
};
const ProtonScreenActionButtons = props => {
  const {
    content,
    isRtamo,
    addonId,
    addonType,
    addonName,
    activeMultiSelect,
    activeSingleSelectSelections,
    textInputs,
    pinnedSites,
    installedAddons
  } = props;
  const defaultValue = content.checkbox?.defaultValue;
  const [isChecked, setIsChecked] = (0,external_React_namespaceObject.useState)(defaultValue || false);
  const buttonRef = external_React_default().useRef(null);
  const shouldFocusButton = content?.primary_button?.should_focus_button;
  (0,external_React_namespaceObject.useEffect)(() => {
    if (shouldFocusButton) {
      buttonRef.current?.focus();
    }
  }, [shouldFocusButton]);
  if (!content.primary_button && !content.secondary_button && !content.additional_button) {
    return null;
  }
  if (isRtamo) {
    content.primary_button.label.string_id = addonType?.includes("theme") ? "return-to-amo-add-theme-label" : "mr1-return-to-amo-add-extension-label";
  }

  // If we have a multi-select screen, we want to disable the primary button
  // until the user has selected at least one item.
  const isPrimaryDisabled = disabledValue => {
    if (disabledValue === "hasActiveMultiSelect") {
      if (!activeMultiSelect) {
        return true;
      }

      // Check if there's at least one selection in any of the multiselects
      for (const selectKey in activeMultiSelect) {
        if (activeMultiSelect[selectKey]?.length > 0) {
          return false;
        }
      }
      return true;
    }
    // Only disables the primary button until at least one single-select
    // option is chosen.
    if (disabledValue === "hasActiveSingleSelect") {
      if (!activeSingleSelectSelections) {
        return true;
      }
      return !Object.values(activeSingleSelectSelections).some(val => val && val !== "none");
    }
    if (disabledValue === "hasTextInput") {
      // For text input, we check if the user has entered any text in the
      // textarea(s) present on the screen.
      if (!textInputs) {
        return true;
      }
      return Object.values(textInputs).every(input => !input.isValid || input.value.trim().length === 0);
    }
    // Disables the primary button until the user has pinned at least one site.
    if (disabledValue === "hasPinnedSite") {
      return !pinnedSites;
    }
    return disabledValue;
  };
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: `action-buttons ${content.additional_button ? "additional-cta-container" : ""}`,
    flow: content.additional_button?.flow,
    alignment: content.additional_button?.alignment
  }, isRtamo ? /*#__PURE__*/external_React_default().createElement(InstallButton, {
    key: addonId,
    addonId: addonId,
    addonType: addonType,
    addonName: addonName,
    index: "primary_button",
    handleAction: props.handleAction,
    installedAddons: installedAddons,
    install_label: content.primary_button.label,
    install_complete_label: content.primary_button.install_complete_label
  }) : /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.primary_button?.label
  }, /*#__PURE__*/external_React_default().createElement("button", {
    ref: buttonRef,
    className: `${content.primary_button?.style ?? "primary"}${content.primary_button?.has_arrow_icon ? " arrow-icon" : ""}`
    // Whether or not the checkbox is checked determines which action
    // should be handled. By setting value here, we indicate to
    // this.handleAction() where in the content tree it should take
    // the action to execute from.
    ,
    value: isChecked ? "checkbox" : "primary_button",
    disabled: isPrimaryDisabled(content.primary_button?.disabled),
    onClick: props.handleAction,
    "data-l10n-args": addonName ? JSON.stringify({
      "addon-name": addonName
    }) : ""
  })), content.additional_button ? /*#__PURE__*/external_React_default().createElement(AdditionalCTA, {
    content: content,
    handleAction: props.handleAction,
    activeMultiSelect: activeMultiSelect,
    textInputs: textInputs
  }) : null, content.checkbox ? /*#__PURE__*/external_React_default().createElement("div", {
    className: "checkbox-container"
  }, /*#__PURE__*/external_React_default().createElement("input", {
    type: "checkbox",
    id: "action-checkbox",
    checked: isChecked,
    onChange: () => {
      setIsChecked(!isChecked);
    }
  }), /*#__PURE__*/external_React_default().createElement(Localized, {
    text: content.checkbox.label
  }, /*#__PURE__*/external_React_default().createElement("label", {
    htmlFor: "action-checkbox"
  }))) : null, content.secondary_button ? /*#__PURE__*/external_React_default().createElement(SecondaryCTA, {
    content: content,
    handleAction: props.handleAction,
    activeMultiSelect: activeMultiSelect,
    textInputs: textInputs
  }) : null);
};
class ProtonScreen extends (external_React_default()).PureComponent {
  componentDidMount() {
    // Don't focus on main content if it is a feature callout
    // See Bug 1985939
    if (this.props.content?.position === "callout") {
      return;
    }

    // For requireAction screens, focus the title heading instead of the
    // alertdialog container.
    // Prevents Orca from misreading tab navigated elements.
    if (this.props.requireAction && this.titleHeader) {
      this.titleHeader.focus();
    } else {
      this.mainContentHeader.focus();
    }
  }
  getScreenClassName(includeNoodles, hasZapBorder, hasZapShadow, isVideoOnboarding, isAddonsPicker) {
    if (isVideoOnboarding) {
      return "with-video";
    }
    if (isAddonsPicker) {
      return "addons-picker";
    }
    const screenClass = `screen-${this.props.order % 2 !== 0 ? 1 : 2}`;
    const dialogInitial = this.props.isFirstScreen && this.props.previousOrder < 0 ? `dialog-initial` : ``;
    const dialogLast = this.props.isLastScreen ? `dialog-last` : ``;
    const zapBorder = hasZapBorder ? `zap-border` : ``;
    const zapShadow = hasZapShadow ? `zap-shadow` : ``;
    return `${screenClass} ${dialogInitial} ${dialogLast} ${zapBorder} ${zapShadow} ${includeNoodles ? `with-noodles` : ``}`;
  }
  renderTitle({
    title,
    title_logo
  }) {
    const titleRef = this.props.requireAction ? input => {
      this.titleHeader = input;
    } : null;
    if (title_logo) {
      const {
        alignment,
        ...rest
      } = title_logo;
      return /*#__PURE__*/external_React_default().createElement("div", {
        className: "inline-icon-container",
        alignment: alignment ?? "center"
      }, this.renderPicture({
        ...rest
      }), /*#__PURE__*/external_React_default().createElement(Localized, {
        text: title
      }, /*#__PURE__*/external_React_default().createElement("h1", {
        id: "mainContentHeader",
        tabIndex: this.props.requireAction ? -1 : undefined,
        ref: titleRef
      })));
    }
    return /*#__PURE__*/external_React_default().createElement(Localized, {
      text: title
    }, /*#__PURE__*/external_React_default().createElement("h1", {
      id: "mainContentHeader",
      tabIndex: this.props.requireAction ? -1 : undefined,
      ref: titleRef
    }));
  }
  renderPicture(image) {
    const {
      imageURL = "chrome://branding/content/about-logo.svg",
      darkModeImageURL,
      reducedMotionImageURL,
      darkModeReducedMotionImageURL,
      videoURL,
      alt = "",
      width,
      height,
      marginBlock,
      marginInline,
      style,
      imgStyle,
      className = "logo-container"
    } = resolveDirectionalImage(image);
    function getLoadingStrategy() {
      for (let url of [imageURL, darkModeImageURL, reducedMotionImageURL, darkModeReducedMotionImageURL]) {
        if (MultiStageUtils.getLoadingStrategyFor(url) === "lazy") {
          return "lazy";
        }
      }
      return "eager";
    }
    const containerStyle = {
      marginInline,
      marginBlock,
      ...style
    };

    // videoURL lets this render a one-shot animation instead of a static image.
    // It plays once and holds its last frame. Users who prefer reduced motion
    // fall through to the static <picture>/<img> below.
    const prefersReducedMotion = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (videoURL && !prefersReducedMotion) {
      return /*#__PURE__*/external_React_default().createElement("div", {
        className: className,
        style: containerStyle
      }, /*#__PURE__*/external_React_default().createElement(Localized, {
        text: alt
      }, /*#__PURE__*/external_React_default().createElement("div", {
        className: "sr-only logo-alt"
      })), /*#__PURE__*/external_React_default().createElement("video", {
        className: "brand-logo",
        style: {
          height,
          width,
          ...imgStyle
        },
        src: videoURL,
        autoPlay: true,
        muted: true,
        playsInline: true,
        role: alt ? null : "presentation"
      }));
    }
    return /*#__PURE__*/external_React_default().createElement("picture", {
      className: className,
      style: containerStyle
    }, darkModeReducedMotionImageURL ? /*#__PURE__*/external_React_default().createElement("source", {
      srcset: darkModeReducedMotionImageURL,
      media: "(prefers-color-scheme: dark) and (prefers-reduced-motion: reduce)"
    }) : null, darkModeImageURL ? /*#__PURE__*/external_React_default().createElement("source", {
      srcset: darkModeImageURL,
      media: "(prefers-color-scheme: dark)"
    }) : null, reducedMotionImageURL ? /*#__PURE__*/external_React_default().createElement("source", {
      srcset: reducedMotionImageURL,
      media: "(prefers-reduced-motion: reduce)"
    }) : null, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: alt
    }, /*#__PURE__*/external_React_default().createElement("div", {
      className: "sr-only logo-alt"
    })), /*#__PURE__*/external_React_default().createElement("img", {
      className: "brand-logo",
      style: {
        height,
        width,
        ...imgStyle
      },
      src: imageURL,
      alt: "",
      loading: getLoadingStrategy(),
      role: alt ? null : "presentation"
    }));
  }
  renderNoodles() {
    return /*#__PURE__*/external_React_default().createElement((external_React_default()).Fragment, null, /*#__PURE__*/external_React_default().createElement("div", {
      className: "noodle orange-L"
    }), /*#__PURE__*/external_React_default().createElement("div", {
      className: "noodle purple-C"
    }), /*#__PURE__*/external_React_default().createElement("div", {
      className: "noodle solid-L"
    }), /*#__PURE__*/external_React_default().createElement("div", {
      className: "noodle outline-L"
    }), /*#__PURE__*/external_React_default().createElement("div", {
      className: "noodle yellow-circle"
    }));
  }
  renderLastCardImage(content) {
    const {
      width,
      height,
      marginBlock,
      marginInline,
      ...image
    } = content.center_image ?? {};
    return /*#__PURE__*/external_React_default().createElement("div", {
      className: "last-card-image",
      style: {
        "--last-card-image-width": width,
        "--last-card-image-height": height,
        "--last-card-picture-margin-block": marginBlock,
        "--last-card-picture-margin-inline": marginInline
      }
    }, content.center_image ? this.renderPicture({
      ...image,
      className: "center-image"
    }) : null);
  }

  // Draws the front card plus one back card for each screen still to come, up
  // to two.
  renderCardStackLayers() {
    const {
      order = 0,
      totalNumberOfScreens = 1
    } = this.props;
    const cardsBehind = totalNumberOfScreens - order - 1;
    return /*#__PURE__*/external_React_default().createElement((external_React_default()).Fragment, null, /*#__PURE__*/external_React_default().createElement("div", {
      className: "card-stack-front"
    }), cardsBehind >= 1 ? /*#__PURE__*/external_React_default().createElement("div", {
      className: "card-stack-layer-1"
    }) : null, cardsBehind >= 2 ? /*#__PURE__*/external_React_default().createElement("div", {
      className: "card-stack-layer-2"
    }) : null);
  }
  renderCornerImage(anchor) {
    const cornerImage = this.props.content.corner_image;
    // Resolve RTL overrides before picking the paused URL
    const image = resolveDirectionalImage(cornerImage);
    const paused = this.props.animationsPaused;
    const position = resolveCornerImagePosition(cornerImage.position);
    const entranceAnimation = cornerImage.entrance_animation ?? {};
    const entranceType = CORNER_IMAGE_ENTRANCE_ANIMATIONS.has(entranceAnimation.type) ? entranceAnimation.type : DEFAULT_CORNER_IMAGE_ENTRANCE_ANIMATION;
    return /*#__PURE__*/external_React_default().createElement("div", {
      className: "corner-image-container"
    }, this.renderPicture({
      imageURL: paused && image.reducedMotionImageURL || image.imageURL,
      darkModeImageURL: paused && image.darkModeReducedMotionImageURL || image.darkModeImageURL,
      reducedMotionImageURL: image.reducedMotionImageURL,
      darkModeReducedMotionImageURL: image.darkModeReducedMotionImageURL,
      height: image.height,
      width: image.width,
      marginBlock: image.marginBlock,
      marginInline: image.marginInline,
      style: {
        // Read indirectly by _multistage.scss, so reduced motion can
        // override them. Undefined values fall through to its defaults.
        "--corner-image-entrance-distance": entranceAnimation.distance,
        "--corner-image-entrance-duration": entranceAnimation.duration,
        "--corner-image-entrance-delay": entranceAnimation.delay,
        ...image.style
      },
      className: `corner-image ${position}${anchor === "screen" ? ` entrance-${entranceType}` : ""}`
    }));
  }
  renderLanguageSwitcher() {
    return this.props.content.languageSwitcher ? /*#__PURE__*/external_React_default().createElement(LanguageSwitcher, {
      content: this.props.content,
      handleAction: this.props.handleAction,
      negotiatedLanguage: this.props.negotiatedLanguage,
      langPackInstallPhase: this.props.langPackInstallPhase,
      messageId: this.props.messageId
    }) : null;
  }
  renderDismissButton() {
    const {
      size,
      marginBlock,
      marginInline,
      label,
      background
    } = this.props.content.dismiss_button;
    return /*#__PURE__*/external_React_default().createElement("button", {
      className: `dismiss-button ${background ? "with-background" : ""}`,
      onClick: this.props.handleAction,
      value: "dismiss_button",
      "data-l10n-id": label?.string_id || "spotlight-dialog-close-button",
      "button-size": size,
      style: {
        marginBlock,
        marginInline
      }
    });
  }
  renderMoreButton() {
    return /*#__PURE__*/external_React_default().createElement(SubmenuButton, {
      content: this.props.content,
      handleAction: this.props.handleAction,
      buttonType: "more"
    });
  }
  renderStepsIndicator() {
    const {
      order,
      previousOrder,
      content,
      totalNumberOfScreens: total,
      aboveButtonStepsIndicator
    } = this.props;
    const currentStep = (order ?? 0) + 1;
    const previousStep = (previousOrder ?? -1) + 1;
    return /*#__PURE__*/external_React_default().createElement("div", {
      id: "steps",
      className: `steps${content.progress_bar ? " progress-bar" : ""}`,
      "above-button": aboveButtonStepsIndicator ? "" : null,
      "data-l10n-id": content.steps_indicator?.string_id || "onboarding-welcome-steps-indicator-label",
      "data-l10n-args": JSON.stringify({
        current: currentStep,
        total: total ?? 0
      }),
      "data-l10n-attrs": "aria-label",
      role: "progressbar",
      "aria-valuenow": currentStep,
      "aria-valuemin": 1,
      "aria-valuemax": total
    }, content.progress_bar ? /*#__PURE__*/external_React_default().createElement(ProgressBar, {
      step: currentStep,
      previousStep: previousStep,
      totalNumberOfScreens: total
    }) : /*#__PURE__*/external_React_default().createElement(StepsIndicator, {
      order: order,
      totalNumberOfScreens: total
    }));
  }
  getEffectiveBackground(content) {
    if (!["split", "card-stack"].includes(content.position)) {
      const gradient = content.zap_border_gradient || "linear-gradient(96deg, #B89CFF 20.68%, #FF9565 79.34%)";
      const combinedBackground = content.background && content.zap_border ? `${gradient} border-box border-area, image(${content.background}) padding-box` : content.background;
      const combinedBackgroundStatic = content.background_static && content.zap_border ? `${gradient} border-box border-area, image(${content.background_static}) padding-box` : content.background_static;
      return this.props.animationsPaused && content.background_static ? combinedBackgroundStatic : combinedBackground;
    }
    return this.props.animationsPaused && content.background_static ? content.background_static : content.background;
  }
  getEffectiveHeroImageUrl(content) {
    if (!content.hero_image) {
      return null;
    }
    return this.props.animationsPaused && content.hero_image.static_url ? content.hero_image.static_url : content.hero_image.url;
  }
  renderAnimationPlayPauseButton() {
    const {
      toggleAnimationsPaused
    } = this.props;
    const paused = !!this.props.animationsPaused;
    const labelId = paused ? "onboarding-animations-play-button" : "onboarding-animations-pause-button";
    return /*#__PURE__*/external_React_default().createElement("moz-button", {
      class: "animation-play-pause-button",
      "data-l10n-id": labelId,
      onClick: toggleAnimationsPaused,
      iconsrc: `resource://content-accessible/media/${paused ? "play" : "pause"}-fill.svg`
    });
  }
  renderSecondarySection(content) {
    const background = this.getEffectiveBackground(content);
    const heroImageUrl = this.getEffectiveHeroImageUrl(content);
    const cardStackImageClass = content.card_stack_image ? `card-stack-image-${content.card_stack_image.type ?? "float"}` : "";
    const tiles = Array.isArray(content.tiles) ? content.tiles : [content.tiles];
    const isPinnableSites = tiles.some(tile => tile?.type === "pinnable_sites");
    let style = {};
    // compute the style prop depending on the message type
    if (content.position === "card-stack" && content.card_stack_image) {
      // set variables to use in the CSS
      style = {
        "--card-stack-bkg": background,
        "--card-stack-bkg-uncropped": content.card_stack_image.background_uncropped ?? background,
        "--card-stack-bkg-medium": content.card_stack_image.background_medium ?? background,
        "--card-stack-bkg-small": content.card_stack_image.background_small ?? background
      };
    } else {
      // pinnable_sites exposes its background through a custom property so the
      // stylesheet can swap the wide-layout image for a narrow gradient without
      // overriding an inline `background` shorthand.
      style = background ? {
        [isPinnableSites ? "--pinnable-sites-bkg" : "background"]: background,
        "--mr-secondary-background-position-y": content.split_narrow_bkg_position
      } : {};
    }
    return /*#__PURE__*/external_React_default().createElement("div", {
      className: `section-secondary ${content.hide_secondary_section ? "with-secondary-section-hidden" : ""} ${cardStackImageClass}`,
      style: style
    }, content.dismiss_button && content.reverse_split ? this.renderDismissButton() : null, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: content.image_alt_text
    }, /*#__PURE__*/external_React_default().createElement("div", {
      className: "sr-only image-alt",
      role: "img"
    })), content.hero_image ? /*#__PURE__*/external_React_default().createElement(HeroImage, {
      url: heroImageUrl
    }) : this.renderHeroText(content.hero_text), content.show_animation_toggle ? this.renderAnimationPlayPauseButton() : null);
  }
  renderHeroText(hero_text) {
    if (!hero_text) {
      return null;
    }

    // Check if hero_text is a string or an object with string_id property
    // essentially checking if we're using old or new design
    const isSimpleText = typeof hero_text === "string" || typeof hero_text === "object" && hero_text !== null && ("string_id" in hero_text || "raw" in hero_text);
    const HeroTextWrapper = ({
      children,
      className
    }) => /*#__PURE__*/external_React_default().createElement((external_React_default()).Fragment, null, /*#__PURE__*/external_React_default().createElement("div", {
      className: `message-text ${className}`
    }, /*#__PURE__*/external_React_default().createElement("div", {
      className: "spacer-top"
    }), children, /*#__PURE__*/external_React_default().createElement("div", {
      className: "spacer-bottom"
    })));
    if (isSimpleText) {
      return /*#__PURE__*/external_React_default().createElement(HeroTextWrapper, {
        className: "simple"
      }, /*#__PURE__*/external_React_default().createElement(Localized, {
        text: hero_text
      }, /*#__PURE__*/external_React_default().createElement("h1", null)));
    }
    return /*#__PURE__*/external_React_default().createElement(HeroTextWrapper, {
      className: "hero-text"
    }, /*#__PURE__*/external_React_default().createElement(Localized, {
      text: hero_text.title
    }, /*#__PURE__*/external_React_default().createElement("h1", null)), hero_text.subtitle && /*#__PURE__*/external_React_default().createElement(Localized, {
      text: hero_text.subtitle
    }, /*#__PURE__*/external_React_default().createElement("h2", null)));
  }
  renderOrderedContent(content) {
    const elements = [];
    for (const [index, item] of content.entries()) {
      switch (item.type) {
        case "text":
          elements.push(/*#__PURE__*/external_React_default().createElement(LinkParagraph, {
            key: index,
            text_content: item,
            handleAction: this.props.handleAction
          }));
          break;
        case "image":
          elements.push(/*#__PURE__*/external_React_default().createElement((external_React_default()).Fragment, {
            key: index
          }, this.renderPicture({
            imageURL: item.url,
            darkModeImageURL: item.darkModeImageURL,
            height: item.height,
            width: item.width,
            alt: item.alt_text,
            marginInline: item.marginInline,
            className: "inline-image"
          })));
      }
    }
    return /*#__PURE__*/external_React_default().createElement((external_React_default()).Fragment, null, elements);
  }
  renderRTAMOIcon(position, addonType, themeScreenshots, addonIconURL) {
    if (position === "center-large") {
      return /*#__PURE__*/external_React_default().createElement("div", {
        className: "rtamo-icon-wrapper"
      }, /*#__PURE__*/external_React_default().createElement("div", {
        className: "rtamo-icon"
      }, /*#__PURE__*/external_React_default().createElement("img", {
        className: `${addonType?.includes("theme") ? "rtamo-theme-icon" : "brand-logo"}`,
        src: addonType?.includes("theme") ? themeScreenshots[0].url : addonIconURL,
        loading: MultiStageUtils.getLoadingStrategyFor(addonIconURL),
        alt: "",
        role: "presentation"
      })), /*#__PURE__*/external_React_default().createElement("div", {
        className: "logo-separator"
      }), /*#__PURE__*/external_React_default().createElement("div", {
        className: "rtamo-logo"
      }, this.renderPicture({})));
    }
    return /*#__PURE__*/external_React_default().createElement("div", {
      className: "rtamo-icon"
    }, /*#__PURE__*/external_React_default().createElement("img", {
      className: `${addonType?.includes("theme") ? "rtamo-theme-icon" : "brand-logo"}`,
      src: addonType?.includes("theme") ? themeScreenshots[0].url : addonIconURL,
      loading: MultiStageUtils.getLoadingStrategyFor(addonIconURL),
      alt: "",
      role: "presentation"
    }));
  }
  getCombinedInnerStyles(content, isWideScreen) {
    const INNER_CONTENT_CONFIGURABLE_STYLES = ["overflow", "display", "paddingInline", "paddingInlineStart", "paddingInlineEnd", "paddingBlock", "paddingBlockStart", "paddingBlockEnd", "width", "minHeight", "flexGrow"];
    const innerContentStyles = isWideScreen ? content.main_content_style || {} : content.main_content_style_narrow || {};
    const validInnerStyles = MultiStageUtils.getValidStyle(innerContentStyles, INNER_CONTENT_CONFIGURABLE_STYLES) || {};
    return {
      ...validInnerStyles,
      justifyContent: content.split_content_justify_content
    };
  }
  getActionButtonsPosition(content) {
    const VALID_POSITIONS = ["after_subtitle", "after_supporting_content", "end"];
    if (VALID_POSITIONS.includes(content.action_buttons_position)) {
      return content.action_buttons_position;
    }
    // Legacy mapping
    if (content.action_buttons_above_content) {
      return "after_subtitle";
    }
    // Default
    return "end";
  }
  renderActionButtons(position, content) {
    return this.getActionButtonsPosition(content) === position ? /*#__PURE__*/external_React_default().createElement(ProtonScreenActionButtons, {
      content: content,
      isRtamo: this.props.isRtamo,
      installedAddons: this.props.installedAddons,
      addonId: this.props.addonId,
      addonName: this.props.addonName,
      addonType: this.props.addonType,
      handleAction: this.props.handleAction,
      activeMultiSelect: this.props.activeMultiSelect,
      activeSingleSelectSelections: this.props.activeSingleSelectSelections,
      textInputs: this.props.textInputs,
      pinnedSites: this.props.pinnedSites
    }) : null;
  }

  // eslint-disable-next-line complexity
  render() {
    const {
      autoAdvance,
      content,
      isRtamo,
      addonType,
      isSingleScreen,
      forceHideStepsIndicator,
      ariaRole,
      aboveButtonStepsIndicator,
      isWideScreen
    } = this.props;
    const includeNoodles = content.has_noodles;
    const isCenterLargeFullscreen = content.position === "center-large" && !!content.fullscreen;
    // Where the corner image is anchored, which decides where it gets rendered.
    // The fullscreen FRO layout anchors to the window, so its container stays a
    // child of .screen. Every other layout anchors to the card instead, which
    // means rendering inside .section-main (the positioned card wrapper).
    let cornerImageAnchor = null;
    if (content.corner_image) {
      cornerImageAnchor = isCenterLargeFullscreen ? "screen" : "card";
    }
    const secondaryCTATop = content.secondary_button_top ? /*#__PURE__*/external_React_default().createElement(SecondaryCTA, {
      content: content,
      handleAction: this.props.handleAction,
      position: "top"
    }) : null;
    const hasZapBorder = content.zap_border;
    const hasZapShadow = content.zap_shadow;
    // The default screen position is "center"
    const isCenterPosition = ["center", "center-large"].includes(content.position) || !content.position;
    const hideStepsIndicator = autoAdvance || content?.video_container || isSingleScreen || forceHideStepsIndicator;
    const textColorClass = content.text_color ? `${content.text_color}-text` : "";
    // Assign proton screen style 'screen-1' or 'screen-2' to centered screens
    // by checking if screen order is even or odd.
    const screenClassName = isCenterPosition ? this.getScreenClassName(includeNoodles, hasZapBorder, hasZapShadow, content?.video_container, content.tiles?.type === "addons-picker") : `${hasZapBorder ? "zap-border" : ""} ${hasZapShadow ? " zap-shadow" : ""}`;
    const isEmbeddedMigration = content.tiles?.type === "migration-wizard";
    const isSystemPromptStyleSpotlight = content.isSystemPromptStyleSpotlight === true;
    const combinedStyles = this.getCombinedInnerStyles(content, isWideScreen);
    // content.screen_style is a shared mix of screen-level layout tweaks
    // consumed by three different elements below (.screen, .section-main,
    // .main-content), each pulling its own allowlisted subset of it.
    const screenStyleJustifyContent = content.screen_style && MultiStageUtils.getValidStyle(content.screen_style, ["justifyContent"]).justifyContent;
    return /*#__PURE__*/external_React_default().createElement("main", {
      className: `screen ${this.props.id || ""}
          ${screenClassName} ${textColorClass}`,
      "reverse-split": content.reverse_split ? "" : null,
      fullscreen: content.fullscreen ? "" : null,
      style: {
        ...(content.screen_style && MultiStageUtils.getValidStyle(content.screen_style, ["overflow", "display"])),
        // center-large-fullscreen renders its background here, at the
        // full-viewport screen level, rather than on .main-content, so it
        // isn't confined to that inset card and can show behind the
        // blurred glow (see .main-content below).
        background: isCenterLargeFullscreen ? this.getEffectiveBackground(content) : null
      },
      role: ariaRole ?? "alertdialog",
      layout: content.layout,
      pos: content.position || "center",
      "data-theme": content.position === "card-stack" && this.props.activeThemeId ? this.props.activeThemeId : null,
      tabIndex: "-1",
      "aria-labelledby": `mainContentHeader${content.subtitle ? " mainContentSubheader" : ""}`,
      "aria-describedby": "mainContentInner",
      ref: input => {
        this.mainContentHeader = input;
      },
      "no-rdm": content.no_rdm ? "" : null
      // eslint-disable-next-line react/no-unknown-property
      ,
      "initial-card": content.position === "card-stack" && this.props.isFirstScreen && this.props.previousOrder < 0 ? "" : null
    }, content.position === "card-stack" ? this.renderCardStackLayers() : null, cornerImageAnchor === "screen" ? this.renderCornerImage("screen") : null, isCenterPosition ? null : this.renderSecondarySection(content), /*#__PURE__*/external_React_default().createElement("div", {
      className: `section-main ${isEmbeddedMigration ? "embedded-migration" : ""}${isSystemPromptStyleSpotlight ? "system-prompt-spotlight" : ""}`,
      "hide-secondary-section": content.hide_secondary_section ? String(content.hide_secondary_section) : null,
      role: "document",
      style: content.screen_style && MultiStageUtils.getValidStyle(content.screen_style, ["width", "padding", "height"])
    }, cornerImageAnchor === "card" ? this.renderCornerImage("card") : null, isCenterLargeFullscreen ? null : secondaryCTATop, includeNoodles ? this.renderNoodles() : null, content.more_button ? this.renderMoreButton() : null, content.dismiss_button && !content.reverse_split ? this.renderDismissButton() : null, /*#__PURE__*/external_React_default().createElement("div", {
      className: `main-content ${hideStepsIndicator ? "no-steps" : ""}`,
      style: {
        background: isCenterPosition && !isCenterLargeFullscreen && this.getEffectiveBackground(content) ? this.getEffectiveBackground(content) : null,
        width: content.width && !["split", "card-stack"].includes(content.position) ? content.width : null,
        paddingBlock: content.split_content_padding_block ? content.split_content_padding_block : null,
        paddingInline: content.split_content_padding_inline ? content.split_content_padding_inline : null,
        justifyContent: screenStyleJustifyContent
      }
    }, isCenterLargeFullscreen ? secondaryCTATop : null, isCenterPosition && content.show_animation_toggle ? this.renderAnimationPlayPauseButton() : null, content.logo && !content.fullscreen ? this.renderPicture(content.logo) : null, isRtamo && !content.fullscreen ? this.renderRTAMOIcon(content.position, addonType, this.props.themeScreenshots, this.props.addonIconURL) : null, /*#__PURE__*/external_React_default().createElement("div", {
      className: "main-content-inner",
      id: "mainContentInner",
      style: combinedStyles
    }, content.logo && content.fullscreen ? this.renderPicture(content.logo) : null, isRtamo && content.fullscreen ? this.renderRTAMOIcon(content.position, addonType, this.props.themeScreenshots, this.props.addonIconURL) : null, content.title || content.subtitle ? /*#__PURE__*/external_React_default().createElement("div", {
      id: "multi-stage-message-welcome-text",
      className: `welcome-text ${content.title_style || ""}`
    }, content.title ? this.renderTitle(content) : null, content.layout === "last-card" ? this.renderLastCardImage(content) : null, content.subtitle ? /*#__PURE__*/external_React_default().createElement(Localized, {
      text: content.subtitle
    }, /*#__PURE__*/external_React_default().createElement("h2", {
      "data-l10n-args": JSON.stringify({
        "addon-name": this.props.addonName,
        ...this.props.appAndSystemLocaleInfo?.displayNames
      }),
      "aria-flowto": this.props.messageId?.includes("FEATURE_TOUR") ? "steps" : "",
      id: "mainContentSubheader"
    })) : null, this.renderActionButtons("after_subtitle", content), content.cta_paragraph ? /*#__PURE__*/external_React_default().createElement(CTAParagraph, {
      content: content.cta_paragraph,
      handleAction: this.props.handleAction
    }) : null) : null, content.video_container ? /*#__PURE__*/external_React_default().createElement(OnboardingVideo, {
      content: content.video_container,
      handleAction: this.props.handleAction
    }) : null, this.renderLanguageSwitcher(), content?.tiles_container?.position !== "after_supporting_content" ? /*#__PURE__*/external_React_default().createElement(ContentTiles, this.props) : null, content.above_button_content ? this.renderOrderedContent(content.above_button_content) : null, this.renderActionButtons("after_supporting_content", content), content?.tiles_container?.position === "after_supporting_content" ? /*#__PURE__*/external_React_default().createElement(ContentTiles, this.props) : null, !hideStepsIndicator && aboveButtonStepsIndicator ? this.renderStepsIndicator() : null, this.renderActionButtons("end", content),
    /* Fullscreen dot-style step indicator should sit inside the
    main inner content to share its padding, which will be
    configurable with Bug 1956042 */
    !hideStepsIndicator && !aboveButtonStepsIndicator && !content.progress_bar && content.fullscreen ? this.renderStepsIndicator() : null), !hideStepsIndicator && !aboveButtonStepsIndicator && !(content.fullscreen && !content.progress_bar) ? this.renderStepsIndicator() : null)), /*#__PURE__*/external_React_default().createElement(Localized, {
      text: content.info_text
    }, /*#__PURE__*/external_React_default().createElement("span", {
      className: "info-text"
    })));
  }
}
const localizableThingShape = {
  // A raw, untranslated string (typically used for EN-only experiments) or
  // an $l10n object.
  raw: prop_types_default().oneOfType([(prop_types_default()).string, prop_types_default().exact({
    $l10n: prop_types_default().exact({
      // A unique identifier for the string. It can only contain letters,
      // numbers, and hyphens (-).
      id: (prop_types_default()).string,
      // The text of the string.
      text: (prop_types_default()).string,
      // A comment used to provide more context to localizers.
      comment: (prop_types_default()).string
    })
  })]),
  // Fluent string identifier from a .ftl file.
  string_id: (prop_types_default()).string,
  // Arguments for Fluent strings that have variables.
  args: (prop_types_default()).object,
  // A string to use as the element's aria-label attribute value.
  aria_label: (prop_types_default()).string,
  // If true, uses the installed lang pack for the Fluent strings.
  useLangPack: (prop_types_default()).bool,
  // Inline icons inside localized strings. Each entry maps a Fluent
  // data-l10n-name to an icon object.
  inline_icons: (prop_types_default()).object,
  // Adds zap style and content.
  zap: prop_types_default().oneOfType([(prop_types_default()).bool, (prop_types_default()).string]),
  // CSS overrides for configurable styles.
  ...Object.fromEntries(CONFIGURABLE_STYLES.map(key => [key, prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number])]))
};
const localizableThingPropTypes = prop_types_default().oneOfType([(prop_types_default()).string, prop_types_default().exact(localizableThingShape)]);
const actionPropTypes = prop_types_default().exact({
  // The special message action id.
  type: (prop_types_default()).string,
  // The data to pass to the action if needed.
  data: (prop_types_default()).object,
  // If true, dismisses the screen. Can be used in addition to or instead of
  // a special message action type. If set to 'actionResult', the callout
  // will only be dismissed after the special message action has resolved
  // successfully, will only take effect for certain special message ids, and
  // requires setting 'needsAwait' to true.
  dismiss: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
  // If true, the action needs to be awaited. Must be true if 'dismiss' is
  // set to 'actionResult'.
  needsAwait: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
  // If true, navigates to the next step.
  navigate: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
  // If true, goes back to the previous step.
  goBack: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
  // If true, the actions for selected checkbox/radio selections are
  // performed in series. Set to true if this action is for the primary
  // button and the 'multiselect' tile is used.
  collectSelect: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
  // If true, collects all text input on action.
  collectTextInput: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
  // If true, collects content toggle state on action.
  collectContentToggleState: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
  // Indicates that the action should navigate to a different screen.
  advance_screens: prop_types_default().exact({
    // The behavior of the screen navigation. Behaves like 'dismiss'.
    behavior: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
    // How many screens and in which direction to advance. Positive integers
    // advance forward while negative integers advance backward.
    direction: (prop_types_default()).number,
    // The id of the screen to advance to. Id takes priority if both id and
    // direction are provided.
    id: (prop_types_default()).string
  }),
  // If true, adds flow parameters to the action.
  addFlowParams: (prop_types_default()).bool,
  // If true, sends dismiss telemetry when the action is performed.
  sendDismissTelemetry: (prop_types_default()).bool,
  // page_event_listeners actions only. If true, repositions the callout.
  reposition: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).bool]),
  // If true, only fires on the screen's first view.
  once: (prop_types_default()).bool,
  // For tile actions only. The theme to apply. '<event>' uses the selected
  // element's value.
  theme: (prop_types_default()).string,
  // For tile actions only. '<event>' handles the selected element's value as
  // a picker selection.
  picker: (prop_types_default()).string,
  // For tile actions only. If true, saves the active theme as the initial
  // theme to revert to.
  persistActiveTheme: (prop_types_default()).bool
});
const buttonPropTypes = prop_types_default().exact({
  // The text to show inside the button. For dismiss buttons, it is optionally
  // used to control the aria attributes and tooltip.
  label: localizableThingPropTypes,
  // The JEXL targeting for conditional button display. Only available for
  // secondary buttons.
  targeting: (prop_types_default()).string,
  // The special message action invoked if the button is clicked.
  action: actionPropTypes,
  // If true, shows an arrow icon next to the label. Only available for primary
  // and secondary buttons.
  has_arrow_icon: (prop_types_default()).bool,
  // If true, disables the button. If set to 'hasActiveMultiSelect', disables
  // the button until the user selects something in the multiselect tiles. If
  // set to 'hasTextInput', disables the button while the textarea tile is
  // empty or exceeds the character limit. If set to 'hasActiveSingleSelect',
  // disables the button until the user selects an option in the single-select
  // tile (only available for primary buttons). If set to 'hasPinnedSite',
  // disables the button until the screen has had at least one successful pin
  // (only available for primary buttons).
  disabled: prop_types_default().oneOfType([prop_types_default().oneOf(["hasActiveMultiSelect", "hasTextInput", "hasActiveSingleSelect", "hasPinnedSite"]), (prop_types_default()).bool]),
  // Overrides the style of the button. "link" is only available for additional
  // buttons.
  style: prop_types_default().oneOf(["primary", "secondary", "link"]),
  // The text for the RTAMO install button, provided in the primary button.
  install_complete_label: localizableThingPropTypes,
  // If true, the primary button will be focused when the screen is displayed.
  should_focus_button: (prop_types_default()).bool,
  // If there are several buttons, this property of an additional button can
  // control the orientation of all the buttons.
  flow: prop_types_default().oneOf(["row", "column"]),
  // Extra text to show before a secondary button.
  text: localizableThingPropTypes,
  // If there are several buttons, this property of an additional button can
  // control the justification and alignment of the buttons row/column.
  // Defaults to 'end'.
  alignment: prop_types_default().oneOf(["end", "start", "space-between"]),
  // The size of the dismiss_button (20px, 24px, 32px). Defaults to 32px.
  size: prop_types_default().oneOf(["x-small", "small", "large"]),
  // If true, adds a background to the dismiss button.
  background: (prop_types_default()).bool,
  // CSS override for the marginBlock property.
  marginBlock: (prop_types_default()).string,
  // CSS override for the marginInline property.
  marginInline: (prop_types_default()).string
});
const textPropTypes = prop_types_default().oneOfType([localizableThingPropTypes, prop_types_default().arrayOf(prop_types_default().oneOfType([
// Plain text.
(prop_types_default()).string, prop_types_default().exact({
  // Embedded URL link. Dispatches OPEN_URL with `args: href`.
  href: (prop_types_default()).string,
  // OPEN_URL `where` argument. Defaults to "tab". Only meaningful
  // alongside `href`.
  where: (prop_types_default()).string,
  // Inline link key. Resolved against
  // `screen.content[link_key].action`. Mutually exclusive with
  // `href`; if both are set, `href` wins.
  link_key: (prop_types_default()).string,
  // An action to dispatch when the link is clicked, specified
  // inline rather than looked up by key. Takes precedence over
  // `href` and `link_key`. When `href` is also set it is still
  // rendered on the anchor (so the link has a visible target and
  // context menu), but the click dispatches this action instead of
  // OPEN_URL.
  action: actionPropTypes,
  // Reported as the telemetry `source` when this segment's link is
  // clicked. Only used alongside `action`; `link_key` segments
  // report the link key instead.
  id: (prop_types_default()).string,
  ...localizableThingShape
}), prop_types_default().shape({
  // The URL of the inline image.
  imageURL: (prop_types_default()).string,
  // Optional alternative URL used in RTL locales.
  rtlImageURL: (prop_types_default()).string,
  // Plain text, defaults to ''. For localized alt text, put the image in
  // the Fluent string with data-l10n-name.
  alt: (prop_types_default()).string
})]))]);
const sharedContentTilesProps = {
  // CSS overrides of the content tile. Any CSS properties starting with '--'
  // are also allowed.
  style: (prop_types_default()).object,
  // The content tile id.
  id: (prop_types_default()).string,
  // The content tile header.
  header: prop_types_default().exact({
    // The tile header title.
    title: localizableThingPropTypes,
    // The tile header subtitle.
    subtitle: localizableThingPropTypes,
    // The tile header title if the tile type is a textbox and the
    // contentToggleChecked is false.
    alternateTitle: localizableThingPropTypes,
    // CSS overrides of the tile header.
    style: prop_types_default().exact({
      ...Object.fromEntries(HEADER_STYLES.map(key => [key, prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number])]))
    }),
    // If true, adds the link-style class to the tile header.
    linkStyle: (prop_types_default()).bool
  }),
  // The content tile title.
  title: localizableThingPropTypes,
  // The content tile subtitle.
  subtitle: localizableThingPropTypes
};
const addonsPickerDataPropTypes = prop_types_default().exact({
  // The addon container key ID.
  id: (prop_types_default()).string,
  // The name of the addon.
  name: localizableThingPropTypes,
  // The type of the addon.
  type: (prop_types_default()).string,
  // The description of the addon.
  description: localizableThingPropTypes,
  // The icon of the addon.
  icon: (prop_types_default()).string,
  // The optional author of the addon.
  author: prop_types_default().exact({
    byLine: localizableThingPropTypes,
    id: (prop_types_default()).string,
    name: (prop_types_default()).string
  }),
  // The label for the addon install button.
  install_label: localizableThingPropTypes,
  // The complete label for the addon install button.
  install_complete_label: localizableThingPropTypes,
  // The action for the addon install button.
  action: actionPropTypes,
  // The source ID inside the click button telemetry ping sent by the
  // addon install button.
  source_id: (prop_types_default()).string
});
const singleSelectDataPropTypes = prop_types_default().exact({
  // Optionally used to control the aria description.
  description: localizableThingPropTypes,
  // If true, prevents the single-select tile from being clickable and usable.
  inert: (prop_types_default()).bool,
  // The icon displayed for the single select tile.
  icon: prop_types_default().shape({
    background: (prop_types_default()).string
  }),
  // The id of the single select tile.
  id: (prop_types_default()).string,
  // Text displayed in the single select tile with label-text styling.
  label: localizableThingPropTypes,
  // Items or text displayed below the label text.
  body: prop_types_default().oneOfType([localizableThingPropTypes, prop_types_default().exact({
    items: prop_types_default().arrayOf(prop_types_default().exact({
      icon: (prop_types_default()).object,
      text: localizableThingPropTypes,
      style: (prop_types_default()).object
    }))
  })]),
  // Text displayed below the label and body texts with subtitle-text
  // styling.
  subtitle: localizableThingPropTypes,
  // The theme to be applied when the tile is clicked.
  theme: (prop_types_default()).string,
  // Optional hover tooltip for the single select tile.
  tooltip: localizableThingPropTypes,
  // Optional type defined for the single select tile for styling.
  type: (prop_types_default()).string,
  // Optional flair text.
  flair: prop_types_default().shape({
    centered: (prop_types_default()).bool,
    spacer: (prop_types_default()).bool,
    text: localizableThingPropTypes
  }),
  // CSS overrides for the single select tile.
  style: (prop_types_default()).object,
  // Optional button that can be added to the single select tile.
  tilebutton: prop_types_default().shape({
    label: localizableThingPropTypes,
    style: prop_types_default().oneOf(["primary", "secondary"]),
    action: actionPropTypes
  }),
  // JEXL targeting evaluated to determine whether or not to display this
  // single select tile item.
  targeting: (prop_types_default()).string,
  // The pill inside the pill navigation component corresponding to this single
  // select tile.
  pill: prop_types_default().exact({
    label: localizableThingPropTypes,
    icon: (prop_types_default()).string
  })
});
const multiSelectDataPropTypes = prop_types_default().exact({
  // A unique id for this multiselect item.
  id: (prop_types_default()).string,
  // The type of multiselect item.
  type: prop_types_default().oneOf(["checkbox", "radio"]),
  // Required for radio types. Set the same group for radios to ensure
  // only one of them can be selected at a time.
  group: (prop_types_default()).string,
  // The default checked/unchecked value of the multiselect item.
  defaultValue: (prop_types_default()).bool,
  // The JEXL targeting that determines whether or not to show this
  // multiselect item.
  targeting: (prop_types_default()).string,
  // The label for the multiselect item.
  label: localizableThingPropTypes,
  // Supporting copy for the item, rendered as a paragraph after the
  // label and wired to the checkbox with `aria-describedby`. In the
  // "select-card" and "grouped-card" designs it becomes a second,
  // deemphasized line beneath the label.
  description: localizableThingPropTypes,
  // The special message action performed when the user clicks the
  // primary button.
  action: actionPropTypes,
  // If true, randomizes the order of the multiselect items. By
  // default, the items appear in the order they're listed in the data
  // array.
  randomize: (prop_types_default()).bool,
  // CSS overrides for the div box containing the item and label.
  style: (prop_types_default()).object,
  // An optional icon that can replace the checkbox/radio buttons using
  // CSS overrides.
  icon: prop_types_default().exact({
    style: (prop_types_default()).object
  }),
  // A note shown below the item when it is unchecked, which disappears
  // when checked. The note is rendered in an `aria-live` region that
  // is always present in the DOM, so assistive technology announces it
  // when it appears. It is laid out as a full-width row beneath the
  // item, so it is meant for wide surfaces such as about:welcome or a
  // fullscreen Spotlight. It is not compatible with
  // `multiSelectItemDesign: "picker"`, and is not recommended in a
  // feature callout panel, which is too narrow for it.
  uncheckedNotice: prop_types_default().exact({
    title: localizableThingPropTypes,
    subtitle: localizableThingPropTypes,
    iconURL: (prop_types_default()).string
  })
});
const actionChecklistDataPropTypes = prop_types_default().exact({
  // The key of the action checklist item.
  id: (prop_types_default()).string,
  // The source ID used in telemetry pings.
  source_id: (prop_types_default()).string,
  // JEXL targeting that is evaluated to determine if this action item has been
  // completed or not.
  targeting: (prop_types_default()).string,
  // Text for the action checklist item.
  label: localizableThingPropTypes,
  // The special message action invoked when the action checklist item is
  // clicked.
  action: actionPropTypes,
  // If true, shows the external link icon.
  showExternalLinkIcon: (prop_types_default()).bool
});
const pinnableSitesDataPropTypes = prop_types_default().exact({
  // The pinnable site item key.
  id: (prop_types_default()).string,
  // The name of the pinnable site item.
  name: localizableThingPropTypes,
  // The description of the pinnable site item.
  description: localizableThingPropTypes,
  // The URL of the icon inside the pinnable site item.
  iconUrl: (prop_types_default()).string,
  // The pinnable site URL.
  url: (prop_types_default()).string,
  // Sent in PIN_SITE telemetry ping.
  personalized: (prop_types_default()).bool,
  // The title of the pinnable site item.
  title: localizableThingPropTypes
});
const tilePropType = prop_types_default().oneOfType([prop_types_default().exact({
  // The type of tile. More details can be found in ContentTiles.jsx.
  type: prop_types_default().oneOf(["link"]).isRequired,
  // The action for link, single-select, or theme tiles.
  action: actionPropTypes,
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in AddonsPicker.jsx.
  type: prop_types_default().oneOf(["addons-picker"]).isRequired,
  // Tile configurations needed for the tile type.
  data: prop_types_default().oneOfType([addonsPickerDataPropTypes, prop_types_default().arrayOf(addonsPickerDataPropTypes)]),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in SingleSelect.jsx.
  type: prop_types_default().oneOf(["theme", "single-select"]).isRequired,
  category: prop_types_default().exact({
    type: prop_types_default().oneOf(["theme", "single-select"])
  }),
  // The action for link, single-select, or theme tiles.
  action: actionPropTypes,
  // The id of an item inside `data` that will be the default selected
  // item.
  selected: (prop_types_default()).string,
  // If true and applicable, automatically triggers the action for the
  // default selected tile.
  autoTrigger: (prop_types_default()).bool,
  // Optional visual layout for the tile's items. 'carousel' lays them out in
  // a single row centered on the selected item, with pill navigation above.
  layout: prop_types_default().oneOf(["carousel"]),
  // Only applies when 'layout' is 'carousel'. Accessible name for the
  // carousel pill navigation.
  pill_nav_label: localizableThingPropTypes,
  // Screen-reader-only accessible name for the group of options. Unlike
  // `subtitle`, it is not rendered visibly.
  legend: localizableThingPropTypes,
  // Tile configurations needed for the tile type.
  data: prop_types_default().oneOfType([singleSelectDataPropTypes, prop_types_default().arrayOf(singleSelectDataPropTypes)]),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in MobileDownloads.jsx.
  type: prop_types_default().oneOf(["mobile_downloads"]).isRequired,
  // Tile configurations needed for the tile type.
  data: prop_types_default().exact({
    // An optional QR code to display in the tile to encourage users to
    // download Firefox.
    QR_code: prop_types_default().exact({
      image_url: (prop_types_default()).string,
      alt_text: localizableThingPropTypes
    }),
    // An optional email link that users can use to email themselves a
    // download link.
    email: prop_types_default().exact({
      link_text: (prop_types_default()).string
    })
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in MultiSelect.jsx.
  type: prop_types_default().oneOf(["multiselect"]).isRequired,
  // Alternate presentations for the multiselect items.
  multiSelectItemDesign: prop_types_default().oneOf(["picker", "select-card", "grouped-card"]),
  // Optional text for a multistage multiselect label.
  label: localizableThingPropTypes,
  // Optional text for a multistage multiselect footer label.
  footer: prop_types_default().exact({
    checkedLabel: localizableThingPropTypes,
    unCheckAllLabel: localizableThingPropTypes
  }),
  // Tile configurations needed for the tile type.
  data: prop_types_default().oneOfType([multiSelectDataPropTypes, prop_types_default().arrayOf(multiSelectDataPropTypes)]),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in TextAreaTile.jsx.
  type: prop_types_default().oneOf(["textarea"]).isRequired,
  // Tile configurations needed for the tile type. Messages using this tile
  // must set `write_in_microsurvey: true` in their content, which applies
  // the write-in microsurvey data policy.
  data: prop_types_default().exact({
    // The textarea tile id.
    id: (prop_types_default()).string,
    // The character limit set for the textarea.
    character_limit: (prop_types_default()).number,
    // CSS overrides for the textarea container div.
    container_style: (prop_types_default()).object,
    // CSS overrides for the textarea character counter div.
    char_counter_style: (prop_types_default()).object,
    // CSS overrides for the textarea.
    textarea_style: (prop_types_default()).object,
    // The number of rows for the textarea.
    rows: (prop_types_default()).number,
    // The number of columns for the textarea.
    column: (prop_types_default()).number,
    // Optional placeholder text in the textarea.
    placeholder: (prop_types_default()).string
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in
  // EmbeddedMigrationWizard.jsx.
  type: prop_types_default().oneOf(["migration-wizard"]).isRequired,
  // Optional configuration options for the migration wizard.
  migration_wizard_options: prop_types_default().exact({
    // If true, force show import all options.
    force_show_import_all: (prop_types_default()).bool,
    // The title string for the option expander.
    option_expander_title_string: (prop_types_default()).string,
    // If true, hides the option expander subtitle.
    hide_option_expander_subtitle: (prop_types_default()).bool,
    // The success message string after import completion.
    data_import_complete_success_string: (prop_types_default()).string,
    // The header string for the selection section.
    selection_header_string: (prop_types_default()).string,
    // The subheader string for the selection section.
    selection_subheader_string: (prop_types_default()).string,
    // If true, hides the select all option.
    hide_select_all: (prop_types_default()).bool,
    // The inline margin for checkboxes.
    checkbox_margin_inline: (prop_types_default()).string,
    // The block margin for checkboxes.
    checkbox_margin_block: (prop_types_default()).string,
    // The text string for the import button.
    import_button_string: (prop_types_default()).string,
    // The CSS class for the import button.
    import_button_class: (prop_types_default()).string,
    // The font size for the header.
    header_font_size: (prop_types_default()).string,
    // The font weight for the header.
    header_font_weight: (prop_types_default()).string,
    // The block margin for the header.
    header_margin_block: (prop_types_default()).string,
    // The font size for the subheader.
    subheader_font_size: (prop_types_default()).string,
    // The font weight for the subheader.
    subheader_font_weight: (prop_types_default()).string,
    // The block margin for the subheader.
    subheader_margin_block: (prop_types_default()).string
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in
  // EmbeddedThemePicker.jsx.
  type: prop_types_default().oneOf(["theme-picker"]).isRequired,
  // Tile configurations needed for the tile type.
  data: prop_types_default().exact({
    // The install source for this theme picker component.
    installSource: (prop_types_default()).string
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in ActionChecklist.jsx.
  type: prop_types_default().oneOf(["action_checklist"]).isRequired,
  // Tile configurations needed for the tile type.
  data: prop_types_default().oneOfType([actionChecklistDataPropTypes, prop_types_default().arrayOf(actionChecklistDataPropTypes)]),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in EmbeddedBrowser.jsx.
  type: prop_types_default().oneOf(["embedded_browser"]).isRequired,
  // Tile configurations needed for the tile type.
  data: prop_types_default().exact({
    // The URL to open inside the embedded browser component.
    url: (prop_types_default()).string,
    // CSS overrides for the embedded browser component.
    style: (prop_types_default()).object
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in
  // EmbeddedBackupRestore.jsx.
  type: prop_types_default().oneOf(["backup_restore"]).isRequired,
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in
  // EmbeddedFxBackupOptIn.jsx.
  type: prop_types_default().oneOf(["fx_backup_file_path", "fx_backup_password"]).isRequired,
  // Configuration options for the embedded Fx Backup opt-in component.
  options: prop_types_default().exact({
    // If true, then this is the file chooser screen.
    hide_password_input: (prop_types_default()).bool,
    // If true, hides the secondary button.
    hide_secondary_button: (prop_types_default()).bool,
    // The l10n id for the file path label.
    file_path_label: (prop_types_default()).string,
    // The l10n id for the turn on backup header.
    turn_on_backup_header: (prop_types_default()).string,
    // The l10n id for the create password label.
    create_password_label: (prop_types_default()).string,
    // The l10n id for the confirmation label for turning on backup.
    turn_on_backup_confirm_btn_label: (prop_types_default()).string,
    // The l10n id for the cancellation label for turning on backup.
    turn_on_backup_cancel_btn_label: (prop_types_default()).string
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in
  // ConfirmationChecklist.jsx.
  type: prop_types_default().oneOf(["confirmation-checklist"]).isRequired,
  // Tile configurations needed for the tile type.
  data: prop_types_default().exact({
    // CSS overrides for the confirmation checklist container.
    style: (prop_types_default()).object,
    // The confirmation checklist items.
    items: prop_types_default().arrayOf(prop_types_default().exact({
      // The icon for this confirmation checklist item.
      icon: prop_types_default().shape({
        background: (prop_types_default()).string
      }),
      // The text for this confirmation checklist item.
      text: localizableThingPropTypes,
      // The subtext for this confirmation checklist item. Can support
      // <a data-l10n-name></a> markers inside the Fluent string that can
      // be paired with `link_keys`.
      subtext: localizableThingPropTypes,
      // Each item corresponds to a <a data-l10n-name></a> marker inside
      // the subtext Fluent string.
      link_keys: prop_types_default().arrayOf((prop_types_default()).string)
    }))
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in PinnableSitesList.jsx.
  type: prop_types_default().oneOf(["pinnable_sites"]).isRequired,
  // Where the tile draws its sites from. 'curated' (the default) uses the
  // authored 'data' array. 'topFrecentSites' replaces it with the user's
  // own most-used origins, computed locally from history. Currently only
  // supported in Spotlight.
  source: prop_types_default().oneOf(["curated", "topFrecentSites"]),
  // How many tiles the surface shows. Defaults to 5.
  slots: (prop_types_default()).number,
  // Only when source is 'topFrecentSites'. The fewest personalized origins
  // the tile must produce for the message to be shown at all. When the
  // user's history yields fewer, the message is withheld and records no
  // impression. Defaults to 0, which permits an entirely backfilled,
  // curated tile. A value above 'slots' always withholds the message, as
  // does a tile left with no sites at all.
  minPersonalized: (prop_types_default()).number,
  // When personalization yields fewer origins than 'slots', fill the
  // remaining slots from the authored 'data' array rather than leaving
  // them blank. Defaults to true.
  backfill: (prop_types_default()).bool,
  // A label for an optional pin button.
  pinButtonLabel: localizableThingPropTypes,
  // If true, applies the always-visible styling on the pinnable sites
  // list.
  alwaysShowPinButton: (prop_types_default()).bool,
  // Tile configurations needed for the tile type.
  data: prop_types_default().oneOfType([pinnableSitesDataPropTypes, prop_types_default().arrayOf(pinnableSitesDataPropTypes)]),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in ContentToggle.jsx.
  type: prop_types_default().oneOf(["content-toggle"]).isRequired,
  // Tile configurations needed for the tile type.
  data: prop_types_default().exact({
    // The tile data id.
    id: (prop_types_default()).string,
    // The content toggle label.
    label: localizableThingPropTypes,
    // If false, hides the content toggle label.
    visible: (prop_types_default()).bool
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in TextBoxTile.jsx.
  type: prop_types_default().oneOf(["textbox"]).isRequired,
  // Tile configurations needed for the tile type.
  data: prop_types_default().exact({
    // The tile data id.
    id: (prop_types_default()).string,
    // Content inside the textbox-input.
    content: (prop_types_default()).string,
    // Alternate content inside the textbox-input when the content is
    // toggled.
    alternateContent: (prop_types_default()).string,
    // CSS overrides for the textbox-input.
    style: prop_types_default().exact({
      backgroundColor: (prop_types_default()).string,
      maxHeight: (prop_types_default()).string
    })
  }),
  ...sharedContentTilesProps
}), prop_types_default().exact({
  // The type of tile. More details can be found in LinkParagraph.jsx.
  type: prop_types_default().oneOf(["text"]).isRequired,
  // The paragraph text.
  text: textPropTypes,
  // Optional paragraph style.
  font_styles: (prop_types_default()).string,
  // Each item corresponds to a <a data-l10n-name></a> marker inside
  // the text Fluent string.
  link_keys: prop_types_default().arrayOf((prop_types_default()).string),
  ...sharedContentTilesProps
})]);
const screenContentShape = {
  // The layout position of the screen.
  position: prop_types_default().oneOf(["center", "center-large", "split", "callout", "card-stack"]),
  // If true, the screens are displayed in fullscreen.
  fullscreen: (prop_types_default()).bool,
  // If true, the progress bar will be shown. Defaults to true.
  progress_bar: prop_types_default().oneOfType([(prop_types_default()).bool, (prop_types_default()).string]),
  // The default CSS background for the screen.
  background: (prop_types_default()).string,
  // The static CSS background for the screen, provided if the default
  // background has any animated content.
  background_static: (prop_types_default()).string,
  // If true, show the button that pauses and plays animated content on all
  // onboarding screens.
  show_animation_toggle: (prop_types_default()).bool,
  // The hero image in the content.
  hero_image: prop_types_default().exact({
    // The default URL of the hero image.
    url: (prop_types_default()).string,
    // The URL of the static hero image, provided if the default hero image
    // has animated content.
    static_url: (prop_types_default()).string
  }),
  // The image to insert into the secondary section background
  // if the screen is a card stack. "Float" is the default
  // and uses the "background" property under the hood, so no
  // extra URLs are needed.
  card_stack_image: prop_types_default().exact({
    // The image type; 'float' is a centered floating image (default),
    // 'bleed' is an image designed to bleed over the bottom edge of the
    // card, and 'banner' is a wider image that will bleed over two edges,
    // and convert to a centered image at smaller widths.
    type: prop_types_default().oneOf(["float", "bleed", "banner"]),
    // The static CSS background to use with the 'bleed' image type.
    background_uncropped: (prop_types_default()).string,
    // The static CSS background to use at the middle breakpoint
    // for the 'banner' image type.
    background_medium: (prop_types_default()).string,
    // The static CSS background to use at the smallest breakpoint
    // for the 'banner' image type.
    background_small: (prop_types_default()).string
  }),
  // A single checkbox action.
  checkbox: prop_types_default().exact({
    // The text to show next to the checkbox.
    label: localizableThingPropTypes,
    // The default value of the checkbox.
    defaultValue: (prop_types_default()).bool,
    // The special message action invoked if the checkbox is selected.
    action: actionPropTypes
  }),
  // The primary button.
  primary_button: buttonPropTypes,
  // The secondary button.
  secondary_button: buttonPropTypes,
  // The secondary button(s) that are displayed at the top of the screen, above
  // the main content.
  secondary_button_top: prop_types_default().oneOfType([buttonPropTypes, prop_types_default().arrayOf(buttonPropTypes)]),
  // The additional button.
  additional_button: buttonPropTypes,
  // The dismiss button.
  dismiss_button: buttonPropTypes,
  // A submenu button that can be attached to another button.
  submenu_button: prop_types_default().exact({
    // Optionally used to control the aria label and can be used to override
    // CSS styles.
    label: localizableThingPropTypes,
    // Overrides the style of the button. Should be set to the same style as
    // the button it's attached to.
    style: prop_types_default().oneOf(["primary", "secondary"]),
    // The dropdown menu that appears when the user clicks the split button.
    submenu: prop_types_default().arrayOf(prop_types_default().exact({
      // A submenu item can be one of three types.
      type: prop_types_default().oneOf(["action", "menu", "separator"]).isRequired,
      // The id used to identify the submenu item in telemetry.
      id: (prop_types_default()).string,
      // The text to show inside the submenu item.
      label: localizableThingPropTypes,
      // Used only for type 'action'. The special message action invoked if
      // the submenu item is clicked.
      action: actionPropTypes,
      // An optional URL specifying an icon to show next to the label.
      icon: (prop_types_default()).string,
      // Used only for type 'menu'. The submenu items to show when the user
      // hovers over this item. Recursive.
      submenu: prop_types_default().arrayOf((prop_types_default()).object)
    })),
    // The button that the submenu split button is attached to.
    attached_to: prop_types_default().oneOf(["secondary_button", "additional_button"])
  }),
  // Hides the secondary section.
  hide_secondary_section: (prop_types_default()).string,
  // The background position for narrow split layouts.
  split_narrow_bkg_position: (prop_types_default()).string,
  // If true, the callout hides on outside clicks.
  autohide: (prop_types_default()).bool,
  // The callout card width as a CSS value.
  width: (prop_types_default()).string,
  // The callout card padding as a CSS value.
  padding: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
  // A layout variant for the screen. 'inline' is a single row layout that
  // works well in tandem with title_logo. 'last-card' is the final card-stack
  // screen, with the title and subtitle split around a centered image slot.
  layout: prop_types_default().oneOf(["inline", "last-card", "survey"]),
  // If true, adds a colorful gradient border to the screen. This is only
  // supported for screens with 'hide_arrow' set to true. There is no effect
  // if HCM or a custom theme add-on is enabled.
  zap_border: (prop_types_default()).bool,
  // If true, adds a colorful gradient shadow to the screen. This is only
  // supported for screens with 'hide_arrow' set to true and either
  // 'absolute_position' or 'arrow_position'. There is no effect if HCM or a
  // custom theme add-on is enabled.
  zap_shadow: (prop_types_default()).bool,
  // If present, a custom gradient to use in conjunction with the
  // 'background' and 'zap_border' properties. Only applied if
  // both other properties are present.
  zap_border_gradient: (prop_types_default()).string,
  // An optional object representing a large illustration to show above other
  // content.
  logo: prop_types_default().exact({
    // The image URL.
    imageURL: (prop_types_default()).string,
    // The dark mode image URL.
    darkModeImageURL: (prop_types_default()).string,
    // The reduced motion image URL.
    reducedMotionImageURL: (prop_types_default()).string,
    // The dark mode reduced motion image URL.
    darkModeReducedMotionImageURL: (prop_types_default()).string,
    // A video URL, played once, instead of the images above. Ignored (falls
    // back to the image URLs above) for users who prefer reduced motion.
    videoURL: (prop_types_default()).string,
    // Right-to-left replacements for any of the URLs above, applied over them
    // when the document is RTL. Omitted keys keep their base value.
    rtl: prop_types_default().exact({
      imageURL: (prop_types_default()).string,
      darkModeImageURL: (prop_types_default()).string,
      reducedMotionImageURL: (prop_types_default()).string,
      darkModeReducedMotionImageURL: (prop_types_default()).string,
      videoURL: (prop_types_default()).string
    }),
    // The <img> alt text.
    alt: localizableThingPropTypes,
    // The CSS style overriding the width property.
    width: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the height property.
    height: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the marginBlock property.
    marginBlock: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the marginInline property.
    marginInline: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The style of the image container.
    style: (prop_types_default()).object,
    // More style overrides applied to the <img> element.
    imgStyle: (prop_types_default()).object
  }),
  // An optional object representing an illustration anchored to a corner of the
  // screen. The fullscreen center-large layout anchors it to the window; every
  // other layout anchors it to the card.
  corner_image: prop_types_default().exact({
    // The image URL.
    imageURL: (prop_types_default()).string,
    // The dark mode image URL.
    darkModeImageURL: (prop_types_default()).string,
    // The reduced motion image URL.
    reducedMotionImageURL: (prop_types_default()).string,
    // The dark mode reduced motion image URL.
    darkModeReducedMotionImageURL: (prop_types_default()).string,
    // Right-to-left replacements for any of the URLs above, applied over them
    // when the document is RTL. Omitted keys keep their base value.
    rtl: prop_types_default().exact({
      imageURL: (prop_types_default()).string,
      darkModeImageURL: (prop_types_default()).string,
      reducedMotionImageURL: (prop_types_default()).string,
      darkModeReducedMotionImageURL: (prop_types_default()).string
    }),
    // The corner the illustration is anchored to. Defaults to 'bottom-right'.
    // The -start/-end values are direction-relative and resolve against the
    // text direction, so they mirror in RTL; the left/right values are always
    // that physical corner.
    position: prop_types_default().oneOf(["bottom-left", "bottom-right", "top-left", "top-right", "bottom-start", "bottom-end", "top-start", "top-end"]),
    // The CSS style overriding the width property.
    width: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the height property.
    height: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the marginBlock property.
    marginBlock: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the marginInline property.
    marginInline: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // CSS overrides applied to the illustration container. Avoid 'translate'
    // and 'scale' when using 'entrance_animation', which animates those two
    // properties and would be overridden by them. 'transform' is unaffected.
    style: (prop_types_default()).object,
    // How the illustration animates in each time the screen is entered. The
    // direction is derived from 'position', so a 'bottom-left' illustration
    // rises and a 'top-left' one descends. Every type degrades to an
    // opacity-only fade for users who prefer reduced motion.
    entrance_animation: prop_types_default().exact({
      // The animation to run. Defaults to 'none'.
      type: prop_types_default().oneOf(["none", "fade", "slide-block", "slide-inline", "slide-corner", "zoom"]),
      // The CSS length the illustration travels, for the 'slide-*' types.
      distance: (prop_types_default()).string,
      // The CSS time the animation takes.
      duration: (prop_types_default()).string,
      // The CSS time to wait before starting, for staggering the illustration
      // against the screen's other content.
      delay: (prop_types_default()).string
    })
  }),
  // An optional image shown in the center image slot of the 'last-card'
  // layout, revealed once the text split animation completes.
  center_image: prop_types_default().exact({
    // The image URL.
    imageURL: (prop_types_default()).string,
    // The dark mode image URL.
    darkModeImageURL: (prop_types_default()).string,
    // The reduced motion image URL.
    reducedMotionImageURL: (prop_types_default()).string,
    // The dark mode reduced motion image URL.
    darkModeReducedMotionImageURL: (prop_types_default()).string,
    // Right-to-left replacements for any of the URLs above, applied over them
    // when the document is RTL. Any keys omitted keep their base values.
    rtl: prop_types_default().exact({
      imageURL: (prop_types_default()).string,
      darkModeImageURL: (prop_types_default()).string,
      reducedMotionImageURL: (prop_types_default()).string,
      darkModeReducedMotionImageURL: (prop_types_default()).string
    }),
    // The <img> alt text.
    alt: localizableThingPropTypes,
    // A video URL, played once, instead of the images above. Ignored (falls
    // back to the image URLs above) for users who prefer reduced motion.
    videoURL: (prop_types_default()).string,
    // The CSS width of the image slot. The split animation and margins adapt
    // to it. Defaults to 120px.
    width: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS height of the image slot. Defaults to 120px.
    height: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the marginBlock property. Useful for aligning
    // the image's focal point with the text. Only applies when the text is
    // split around the image, not when stacked at narrow breakpoints.
    marginBlock: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the marginInline property. Only applies when
    // the text is split around the image, not when stacked at narrow breakpoints.
    marginInline: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The style of the image container.
    style: (prop_types_default()).object,
    // More style overrides applied to the <img> element.
    imgStyle: (prop_types_default()).object
  }),
  // The text for the headline.
  title: localizableThingPropTypes,
  // An optional object representing an icon to show next to the title.
  title_logo: prop_types_default().exact({
    // The image URL.
    imageURL: (prop_types_default()).string,
    // The dark mode image URL.
    darkModeImageURL: (prop_types_default()).string,
    // The reduced motion image URL.
    reducedMotionImageURL: (prop_types_default()).string,
    // The dark mode reduced motion image URL.
    darkModeReducedMotionImageURL: (prop_types_default()).string,
    // Right-to-left replacements for any of the URLs above, applied over them
    // when the document is RTL. Any keys omitted keep their base values.
    rtl: prop_types_default().exact({
      imageURL: (prop_types_default()).string,
      darkModeImageURL: (prop_types_default()).string,
      reducedMotionImageURL: (prop_types_default()).string,
      darkModeReducedMotionImageURL: (prop_types_default()).string
    }),
    // The <img> alt text.
    alt: localizableThingPropTypes,
    // A video URL, played once, instead of the images above. Ignored (falls
    // back to the image URLs above) for users who prefer reduced motion.
    videoURL: (prop_types_default()).string,
    // The CSS style overriding the width property.
    width: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the height property.
    height: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the marginBlock property.
    marginBlock: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The CSS style overriding the marginInline property.
    marginInline: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    // The logo alignment relative to the title.
    alignment: prop_types_default().oneOf(["top", "center", "bottom"]),
    // The style of the image container.
    style: (prop_types_default()).object,
    // More style overrides applied to the <img> element.
    imgStyle: (prop_types_default()).object
  }),
  // Optional styling for the title.
  title_style: prop_types_default().oneOf(["fancy", "shine", "fancy shine"]),
  // The text to show below the title.
  subtitle: localizableThingPropTypes,
  // An extra block of configurable content below the title/subtitle but above
  // the main buttons. Can be placed above the 'tiles' by setting
  // 'tiles_container.position' to 'after_supporting_content'.
  above_button_content: prop_types_default().arrayOf(prop_types_default().shape({
    // The type of content.
    type: prop_types_default().oneOf(["text", "image"]),
    // The paragraph text. Can be either a localizableThing that can be
    // combined with 'link_key's to attach actions to the
    // `<a data-l10n-name='...'>` or an array of either raw strings or a
    // localizableThing with 'href'/'link_key'/neither.
    text: textPropTypes,
    // A list of the link keys that exist in screen.content. The value of
    // that key must be an object with an 'action' property and the
    // 'string_id' in the 'text' object must refer to a Fluent string that
    // contains an anchor element with `data-l10n-name='LINK_KEY_NAME'`.
    link_keys: prop_types_default().arrayOf((prop_types_default()).string),
    // Optional paragraph style.
    font_styles: prop_types_default().oneOf(["legal"])
  })),
  // Optionally used to override the aria attributes or tooltip of the steps
  // indicator. Not recommended.
  steps_indicator: prop_types_default().exact({
    string_id: (prop_types_default()).string
  }),
  // Tile object(s) to display on the screen, rendered in ContentTiles.jsx.
  tiles: prop_types_default().oneOfType([prop_types_default().arrayOf(tilePropType), tilePropType]),
  // The tiles container.
  tiles_container: prop_types_default().exact({
    // The position of the tiles container relative to supporting content like
    // 'above_button_content'. By default, it comes before the supporting
    // content.
    position: prop_types_default().oneOf(["after_supporting_content"]),
    // CSS overrides.
    style: prop_types_default().exact({
      ...Object.fromEntries(CONTAINER_STYLES.map(key => [key, prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number])]))
    })
  }),
  // The header for a tiles container.
  tiles_header: prop_types_default().exact({
    title: localizableThingPropTypes.isRequired
  }),
  // If true, applies the reverse split layout onto the screen (i.e., inverts
  // the visual order of the split screens).
  reverse_split: (prop_types_default()).bool,
  // The <img> alt text.
  image_alt_text: localizableThingPropTypes,
  // The hero text.
  hero_text: prop_types_default().oneOfType([localizableThingPropTypes, prop_types_default().exact({
    title: localizableThingPropTypes,
    subtitle: localizableThingPropTypes
  })]),
  // CSS overrides for the main content style on wide screens.
  main_content_style: (prop_types_default()).object,
  // CSS overrides for the main content style on narrow screens.
  main_content_style_narrow: (prop_types_default()).object,
  // A CSS override allowing custom justify content on split screens.
  split_content_justify_content: (prop_types_default()).string,
  // The action button position.
  action_buttons_position: prop_types_default().oneOf(["after_subtitle", "after_supporting_content", "end"]),
  // If true, displays action buttons above main content.
  action_buttons_above_content: prop_types_default().oneOfType([(prop_types_default()).bool, (prop_types_default()).string]),
  // If true, adds noodle illustrations that peek out behind the screen.
  has_noodles: (prop_types_default()).bool,
  // If true, sets the narrow attribute on the outer element of the screen.
  narrow: (prop_types_default()).bool,
  // The language switcher component that appears if there is a language
  // mismatch screen.
  languageSwitcher: prop_types_default().exact({
    downloading: localizableThingPropTypes,
    cancel: localizableThingPropTypes,
    waiting: localizableThingPropTypes,
    skip: localizableThingPropTypes,
    switch: localizableThingPropTypes,
    continue: localizableThingPropTypes,
    action: actionPropTypes
  }),
  // Displays the OnboardingVideo component.
  video_container: prop_types_default().exact({
    // The URL of the video to play.
    video_url: (prop_types_default()).string,
    // If true, autoplay is enabled for the video.
    autoPlay: (prop_types_default()).bool
  }),
  // Overrides all text color on the screen.
  text_color: prop_types_default().oneOf(["light", "dark"]),
  // If true, overrides the Spotlight screen styling to look like the system
  // prompt style.
  isSystemPromptStyleSpotlight: (prop_types_default()).bool,
  // CSS overrides for the screen style.
  screen_style: prop_types_default().exact({
    overflow: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    display: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    height: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    width: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    padding: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
    justifyContent: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number])
  }),
  // If true, prevents the Spotlight from entering responsive design mode at
  // widths less than 800px.
  no_rdm: (prop_types_default()).bool,
  // The CSS override for the paddingBlock styling for split layout contents.
  split_content_padding_block: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
  // The CSS override for the paddingInline styling for split layout contents.
  split_content_padding_inline: prop_types_default().oneOfType([(prop_types_default()).string, (prop_types_default()).number]),
  // Text below the subtitle that can include hyperlinks.
  cta_paragraph: prop_types_default().exact({
    // The text to be displayed.
    text: prop_types_default().shape({
      // The Fluent string id for the paragraph text.
      string_id: (prop_types_default()).string,
      // The name of the `<a data-l10n-name=''></a>` marker inside the
      // string_id.
      string_name: (prop_types_default()).string
    }),
    // The special message action to be invoked when the CTA text is clicked.
    action: actionPropTypes,
    // CSS style overrides for the paragraph text.
    style: (prop_types_default()).object,
    // The icon to be displayed next to the CTA text.
    icon: prop_types_default().shape({
      iconURL: (prop_types_default()).string
    }),
    // If true, applies the info-tile styling to the CTA paragraph.
    info_tile: (prop_types_default()).bool
  }),
  // Info text displayed at the bottom of the screen.
  info_text: localizableThingPropTypes,
  // If true, displays the encrypted backup method as part of the
  // 'fx_backup_file_path' or 'fx_backup_password' tile type.
  isEncryptedBackup: (prop_types_default()).bool,
  // The action for the migration start event as part of the embedded migration
  // wizard component within about:welcome.
  migrate_start: prop_types_default().exact({
    action: actionPropTypes.isRequired
  }),
  // The action for the migration close event as part of the embedded migration
  // wizard component within about:welcome.
  migrate_close: prop_types_default().exact({
    action: actionPropTypes.isRequired
  }),
  // The subtitle text for the action checklist.
  action_checklist_subtitle: localizableThingPropTypes,
  // The remove checklist button in the action checklist.
  remove_checklist_button: prop_types_default().exact({
    // The text inside the remove checklist button.
    label: localizableThingPropTypes,
    // The id used to identify the button in telemetry.
    source_id: (prop_types_default()).string,
    // The special message action to invoke when the button is clicked.
    action: actionPropTypes
  }),
  // A submenu button with a button type of 'more'.
  more_button: prop_types_default().exact({
    submenu: prop_types_default().arrayOf(prop_types_default().exact({
      // A submenu item can be one of three types.
      type: prop_types_default().oneOf(["action", "menu", "separator"]),
      // The id used to identify the submenu item in telemetry.
      id: (prop_types_default()).string,
      // The text to show inside the submenu item.
      label: localizableThingPropTypes,
      // Used only for type 'action'. The special message action invoked if
      // the submenu item is clicked.
      action: actionPropTypes,
      // An optional URL specifying an icon to show next to the label.
      icon: (prop_types_default()).string,
      // Used only for type 'menu'. The submenu items to show when the user
      // hovers over this item. Recursive.
      submenu: prop_types_default().arrayOf((prop_types_default()).object)
    })),
    // Overrides the style of the button.
    style: prop_types_default().oneOf(["primary", "secondary"])
  }),
  // A skip button that is passed into the EmbeddedBackupRestore content tile.
  skip_button: buttonPropTypes,
  // An optional array of event listeners to add to the page where the screen
  // is shown.
  page_event_listeners: prop_types_default().arrayOf(prop_types_default().exact({
    params: prop_types_default().exact({
      // The event type string. Supports any DOM event type, timeout and
      // interval for timers, and internal feature callout events
      // 'touradvance' and 'tourend'.
      type: (prop_types_default()).string,
      // The target selector.
      selector: (prop_types_default()).string,
      // addEventListener options.
      options: prop_types_default().exact({
        // If true, handles events in the capture phase.
        capture: (prop_types_default()).bool,
        // If true, removes the listener after the first event.
        once: (prop_types_default()).bool,
        // If true, prevents the default action in the event handler.
        preventDefault: (prop_types_default()).bool,
        // Used only for timeout and interval event types to invoke the action
        // on a timer.
        interval: (prop_types_default()).number,
        // If true, adds the listener to all windows.
        every_window: (prop_types_default()).bool
      })
    }),
    // The special message action to be invoked.
    action: actionPropTypes
  })),
  // A special message action that fires automatically when the screen is first
  // shown.
  impression_action: actionPropTypes,
  // An action to perform when the Escape key is pressed, or when a page event
  // listener invokes an action containing `dismiss: true`. Unnecessary if
  // your message has a dismiss_button.
  dismiss_action: actionPropTypes,
  // By default, hitting Escape will dismiss the callout, whether it is focused
  // or not. Setting this to true will stop keypresses from dispatching up to
  // the callout from outside it, though they will still work when the callout
  // is focused. Best to leave this as-is.
  ignorekeys: (prop_types_default()).bool,
  // If true, shows the Return to AMO (RTAMO) screen in about:welcome.
  isRtamo: (prop_types_default()).bool,
  // The CSS backdrop for the content.
  backdrop: (prop_types_default()).string,
  backup_show_filepicker: prop_types_default().shape({
    action: actionPropTypes
  }),
  // Add any `link_key` properties that are used in messages in
  //    OnboardingMessageProvider.sys.mjs,
  //    FeatureCalloutMessages.sys.mjs, and
  //    PanelTestProvider.sys.mjs,
  // to prevent the propTypes validation unit test from throwing an invalid
  // prop error.
  here: (prop_types_default()).object,
  settings: (prop_types_default()).object,
  ios: (prop_types_default()).object,
  android: (prop_types_default()).object,
  terms_of_use: (prop_types_default()).object,
  privacy_notice: (prop_types_default()).object,
  "learn-more": (prop_types_default()).object,
  email_link: (prop_types_default()).object
};
const screenContentPropTypes = prop_types_default().exact(screenContentShape);

// Update PropTypes here and in `screenContentShape` whenever any content
// properties are added/removed. See MultiStageProtonScreenSchemas.json for a
// more detailed, non-enforcing schema of the multistage screen content
// properties.
MultiStageProtonScreen.propTypes = {
  // The unique identifier of the screen content. Each screen in a
  // message should have a different ID, which can be referenced in
  // actions to update the tour pref and advance screens.
  id: (prop_types_default()).string.isRequired,
  // The main content of this screen.
  content: screenContentPropTypes
};
;// ./content-src/lib/addUtmParams.mjs
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * BASE_PARAMS keys/values can be modified from outside this file
 */
const BASE_PARAMS = {
  utm_source: "activity-stream",
  utm_campaign: "firstrun",
  utm_medium: "referral",
};

/**
 * Takes in a url as a string or URL object and returns a URL object with the
 * utm_* parameters added to it. If a URL object is passed in, the paraemeters
 * are added to it (the return value can be ignored in that case as it's the
 * same object).
 */
function addUtmParams(url, utmTerm) {
  let returnUrl = url;
  if (typeof returnUrl === "string") {
    returnUrl = new URL(url);
  }
  for (let [key, value] of Object.entries(BASE_PARAMS)) {
    if (!returnUrl.searchParams.has(key)) {
      returnUrl.searchParams.append(key, value);
    }
  }
  if (!returnUrl.searchParams.has("utm_term")) {
    returnUrl.searchParams.append("utm_term", utmTerm);
  }
  return returnUrl;
}

;// ./content-src/components/MultiStageAboutWelcome.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */










// Amount of milliseconds for all transitions to complete (including delays).
const TRANSITION_OUT_TIME = 1000;
// Keep in sync with --card-stack-duration in _multistage.scss.
const CARD_STACK_TRANSITION_OUT_TIME = 400;
const LANGUAGE_MISMATCH_SCREEN_ID = "AW_LANGUAGE_MISMATCH";
const MultiStageAboutWelcome = props => {
  const gateInitialPaint = props.gateInitialPaint ?? false;
  let {
    defaultScreens
  } = props;
  const didFilter = (0,external_React_namespaceObject.useRef)(false);
  const [didMount, setDidMount] = (0,external_React_namespaceObject.useState)(false);
  const [contentToggleChecked, setContentToggleChecked] = (0,external_React_namespaceObject.useState)(true);
  const [screens, setScreens] = (0,external_React_namespaceObject.useState)(defaultScreens);
  const [index, setScreenIndex] = (0,external_React_namespaceObject.useState)(props.startScreen);
  const [previousOrder, setPreviousOrder] = (0,external_React_namespaceObject.useState)(props.startScreen - 1);
  // Gate first paint until we've finished the initial filtering pass.
  const [ready, setReady] = (0,external_React_namespaceObject.useState)(false);
  (0,external_React_namespaceObject.useEffect)(() => {
    (async () => {
      // If we want to load index from history state, we don't want to send impression yet
      if (!didMount) {
        return;
      }
      // On about:welcome first load, screensVisited should be empty
      let screensVisited = didFilter.current ? screens.slice(0, index) : [];
      let upcomingScreens = defaultScreens.filter(s => !screensVisited.find(v => v.id === s.id))
      // Filter out Language Mismatch screen from upcoming
      // screens if screens set from useLanguageSwitcher hook
      // has filtered language screen
      .filter(upcomingScreen => !(!screens.find(s => s.id === LANGUAGE_MISMATCH_SCREEN_ID) && upcomingScreen.id === LANGUAGE_MISMATCH_SCREEN_ID));
      let filteredScreens = screensVisited.concat((await window.AWEvaluateScreenTargeting(upcomingScreens)) ?? upcomingScreens);

      // Use existing screen for the filtered screen to carry over any modification
      // e.g. if AW_LANGUAGE_MISMATCH exists, use it from existing screens
      setScreens(filteredScreens.map(filtered => filtered.id === LANGUAGE_MISMATCH_SCREEN_ID ? screens.find(s => s.id === filtered.id) ?? filtered : filtered));
      // Mark the initial filter pass complete and allow the first paint.
      if (!didFilter.current) {
        didFilter.current = true;
        setReady(true);
      }

      // After completing screen filtering, trigger any unhandled campaign
      // action present in the attribution campaign data. This updates the
      // "trailhead.firstrun.didHandleCampaignAction" preference, marking the
      // actions as complete to prevent them from being handled on subsequent
      // visits to about:welcome. Do not await getting the action to avoid
      // blocking the thread.
      window.AWGetUnhandledCampaignAction?.().then(action => {
        if (typeof action === "string") {
          MultiStageUtils.handleCampaignAction(action, props.message_id);
        }
      }).catch(error => {
        console.error("Failed to get unhandled campaign action:", error);
      });
      const screenInitials = filteredScreens.map(({
        id
      }) => id?.split("_")[1]?.[0]).join("");
      // Send impression ping when respective screen first renders
      // eslint-disable-next-line no-shadow
      filteredScreens.forEach((screen, order) => {
        if (index === order) {
          const messageId = `${props.message_id}_${order}_${screen.id}_${screenInitials}`;
          MultiStageUtils.sendImpressionTelemetry(messageId, {
            screen_family: props.message_id,
            screen_index: order,
            screen_id: screen.id,
            screen_initials: screenInitials,
            ...getTileImpressionContext(screen.content?.tiles)
          });

          // Impression actions should be fired before recording the
          // impression, so the check that ensures that actions run only once
          // has an accurate count of how many impressions have actually occured
          if (screen.content?.impression_action) {
            MultiStageUtils.handleImpressionAction(screen.content.impression_action, messageId, screen.id);
          }
          window.AWAddScreenImpression?.(screen);
        }
      });

      // Remember that a new screen has loaded for browser navigation
      if (props.updateHistory && index > window.history.state) {
        window.history.pushState(index, "");
      }

      // Remember the previous screen index so we can animate the transition
      setPreviousOrder(index);
    })();
  }, [index, didMount]); // eslint-disable-line react-hooks/exhaustive-deps

  const [flowParams, setFlowParams] = (0,external_React_namespaceObject.useState)(null);
  const {
    metricsFlowUri
  } = props;
  (0,external_React_namespaceObject.useEffect)(() => {
    (async () => {
      if (metricsFlowUri) {
        setFlowParams(await MultiStageUtils.fetchFlowParams(metricsFlowUri));
      }
    })();
  }, [metricsFlowUri]);

  // Allow "in" style to render to actually transition towards regular state,
  // which also makes using browser back/forward navigation skip transitions.
  const [transition, setTransition] = (0,external_React_namespaceObject.useState)(props.transitions ? "in" : "");
  (0,external_React_namespaceObject.useEffect)(() => {
    if (transition === "in") {
      // Don't clobber an "out" transition started in the meantime.
      requestAnimationFrame(() => requestAnimationFrame(() => setTransition(prev => prev === "in" ? "" : prev)));
    }
  }, [transition]);
  const isCardStack = defaultScreens?.[0]?.content?.position === "card-stack";
  const transitionOutTime = isCardStack ? CARD_STACK_TRANSITION_OUT_TIME : TRANSITION_OUT_TIME;

  // Transition to next screen, opening about:home on last screen button CTA
  const handleTransition = goBack => {
    // Only handle transitioning out from a screen once.
    if (transition === "out") {
      return;
    }

    // The card stack plays a single exit animation on teardown, so finishing
    // from its last screen would otherwise wait for that twice.
    if (isCardStack && !goBack && index >= screens.length - 1) {
      window.AWFinish();
      return;
    }

    // Start transitioning things "out" immediately when moving forwards.
    setTransition(props.transitions ? "out" : "");

    // Actually move forwards after all transitions finish.
    setTimeout(() => {
      if (goBack) {
        setTransition(props.transitions ? "in" : "");
        setScreenIndex(prevState => prevState - 1);
      } else if (index < screens.length - 1) {
        setTransition(props.transitions ? "in" : "");
        setScreenIndex(prevState => prevState + 1);
      } else {
        window.AWFinish();
      }
    }, props.transitions ? transitionOutTime : 0);
  };
  (0,external_React_namespaceObject.useEffect)(() => {
    // When about:welcome loads (on refresh or pressing back button
    // from about:home), ensure history state usEffect runs before
    // useEffect hook that send impression telemetry
    setDidMount(true);
    if (props.updateHistory) {
      // Switch to the screen tracked in state (null for initial state)
      // or last screen index if a user navigates by pressing back
      // button from about:home
      const handler = ({
        state
      }) => {
        if (transition === "out") {
          return;
        }
        setTransition(props.transitions ? "out" : "");
        setTimeout(() => {
          setTransition(props.transitions ? "in" : "");
          setScreenIndex(Math.min(state, screens.length - 1));
        }, props.transitions ? transitionOutTime : 0);
      };

      // Handle page load, e.g., going back to about:welcome from about:home
      const {
        state
      } = window.history;
      if (state) {
        setScreenIndex(Math.min(state, screens.length - 1));
        setPreviousOrder(Math.min(state, screens.length - 1));
      }

      // Watch for browser back/forward button navigation events
      window.addEventListener("popstate", handler);
      return () => window.removeEventListener("popstate", handler);
    }
    // React calls a non-undefined return value on unmount, so `false` here
    // throws when the message is torn down.
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [multiSelects, setMultiSelects] = (0,external_React_namespaceObject.useState)({});

  // Save the active multi select state for each screen as an object keyed by
  // screen id. Each screen id has an array containing checkbox ids used in
  // handleAction to update MULTI_ACTION data. This allows us to remember the
  // state of each screen's multi select checkboxes when navigating back and
  // forth between screens, while also allowing a message to have more than one
  // multi select screen.
  const [activeMultiSelects, setActiveMultiSelects] = (0,external_React_namespaceObject.useState)({});

  // Save the active single select state for each screen as an object keyed
  // by screen id. Similar to above, this allows us to remember the state of
  // each screen's single select picker when navigating back and forth between
  // screens, and allows us to have multiple single selects on a screen.
  const [activeSingleSelectSelections, setActiveSingleSelectSelections] = (0,external_React_namespaceObject.useState)({});

  // Save textarea inputs for each screen as an object keyed by screen id. It's
  // structured like this: { screenId: { textareaId: { value, isValid } } }
  const [textInputs, setTextInputs] = (0,external_React_namespaceObject.useState)({});

  // Track whether each screen has had at least one successful pin, keyed by
  // screen id. This is a boolean (there is no "unpin"), used to gate a
  // primary button with `disabled: "hasPinnedSite"`.
  const [pinnedSites, setPinnedSites] = (0,external_React_namespaceObject.useState)({});

  // Whether animated backgrounds/illustrations are paused for this session.
  // Defaults to paused when the user has prefers-reduced-motion: reduce set,
  // so we never autoplay motion for those users. The toggle stays consistent
  // among screens once the user interacts with it, and is saved to a pref so
  // it carries across onboarding surfaces (e.g. Spotlight -> about:welcome).
  const [animationsPaused, setAnimationsPaused] = (0,external_React_namespaceObject.useState)(() => typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false);
  (0,external_React_namespaceObject.useEffect)(() => {
    (async () => {
      const saved = await window.AWGetAnimationsPaused?.();
      if (typeof saved === "boolean") {
        setAnimationsPaused(saved);
      }
    })();
    const onPausedChanged = event => setAnimationsPaused(!!event.detail);
    window.addEventListener("AWAnimationsPausedChanged", onPausedChanged);
    return () => window.removeEventListener("AWAnimationsPausedChanged", onPausedChanged);
  }, []);
  const toggleAnimationsPaused = () => {
    const paused = !animationsPaused;
    setAnimationsPaused(paused);
    window.AWSetAnimationsPaused?.(paused);
  };

  // Get the active theme so the rendering code can make it selected
  // by default.
  const [activeTheme, setActiveTheme] = (0,external_React_namespaceObject.useState)(null);
  const [initialTheme, setInitialTheme] = (0,external_React_namespaceObject.useState)(null);
  (0,external_React_namespaceObject.useEffect)(() => {
    (async () => {
      let theme = await window.AWGetSelectedTheme();
      setInitialTheme(theme);
      setActiveTheme(theme);
    })();
  }, []);
  const [activeThemeId, setActiveThemeId] = (0,external_React_namespaceObject.useState)(null);
  (0,external_React_namespaceObject.useEffect)(() => {
    let mounted = true;
    const refreshActiveThemeId = async () => {
      let themeId = await window.AWGetActiveThemeId?.();
      if (mounted) {
        setActiveThemeId(themeId);
      }
    };
    refreshActiveThemeId();
    window.addEventListener("LightweightTheme:Set", refreshActiveThemeId);
    return () => {
      mounted = false;
      window.removeEventListener("LightweightTheme:Set", refreshActiveThemeId);
    };
  }, []);
  const {
    negotiatedLanguage,
    langPackInstallPhase,
    languageFilteredScreens
  } = useLanguageSwitcher(props.appAndSystemLocaleInfo, screens, index, setScreenIndex);
  (0,external_React_namespaceObject.useEffect)(() => {
    setScreens(languageFilteredScreens);
  }, [languageFilteredScreens]);
  const [installedAddons, setInstalledAddons] = (0,external_React_namespaceObject.useState)(null);
  (0,external_React_namespaceObject.useEffect)(() => {
    (async () => {
      let addons = await window.AWGetInstalledAddons();
      setInstalledAddons(addons);
    })();
  }, [index]);

  // Do not render anything until the first filtering pass completes if gating
  // initial paint is enabled.
  if (gateInitialPaint && !ready) {
    return null;
  }
  return /*#__PURE__*/external_React_default().createElement((external_React_default()).Fragment, null, /*#__PURE__*/external_React_default().createElement("div", {
    className: `outer-wrapper onboardingContainer proton transition-${transition}`,
    style: props.backdrop ? {
      background: props.backdrop
    } : {}
  }, screens.map((currentScreen, order) => {
    const isFirstScreen = currentScreen === screens[0];
    const isLastScreen = currentScreen === screens[screens.length - 1];
    const totalNumberOfScreens = screens.length;
    const isSingleScreen = totalNumberOfScreens === 1;
    const setActiveMultiSelect = (valueOrFn, multiSelectId) => {
      setActiveMultiSelects(prevState => {
        const currentScreenSelections = prevState[currentScreen.id] || {};
        return {
          ...prevState,
          [currentScreen.id]: {
            ...currentScreenSelections,
            [multiSelectId]: typeof valueOrFn === "function" ? valueOrFn(currentScreenSelections[multiSelectId]) : valueOrFn
          }
        };
      });
    };
    const setScreenMultiSelects = (valueOrFn, multiSelectId) => {
      setMultiSelects(prevState => {
        const currentMultiSelects = prevState[currentScreen.id] || {};
        return {
          ...prevState,
          [currentScreen.id]: {
            ...currentMultiSelects,
            [multiSelectId]: typeof valueOrFn === "function" ? valueOrFn(currentMultiSelects[multiSelectId]) : valueOrFn
          }
        };
      });
    };
    const setActiveSingleSelectSelection = (valueOrFn, singleSelectId) => {
      setActiveSingleSelectSelections(prevState => {
        const currentScreenSelections = prevState[currentScreen.id] || {};
        return {
          ...prevState,
          [currentScreen.id]: {
            ...currentScreenSelections,
            [singleSelectId]: typeof valueOrFn === "function" ? valueOrFn(prevState[currentScreen.id]) : valueOrFn
          }
        };
      });
    };
    const setPinnedSite = () => {
      setPinnedSites(prevState => ({
        ...prevState,
        [currentScreen.id]: true
      }));
    };
    const setTextInput = (value, inputId) => {
      setTextInputs(prevState => {
        const currentScreenInputs = prevState[currentScreen.id] || {};
        return {
          ...prevState,
          [currentScreen.id]: {
            ...currentScreenInputs,
            [inputId]: value
          }
        };
      });
    };
    return index === order ? /*#__PURE__*/external_React_default().createElement(WelcomeScreen, {
      key: currentScreen.id + order,
      id: currentScreen.id,
      totalNumberOfScreens: totalNumberOfScreens,
      isFirstScreen: isFirstScreen,
      isLastScreen: isLastScreen,
      isSingleScreen: isSingleScreen,
      order: order,
      previousOrder: previousOrder,
      content: currentScreen.content,
      navigate: handleTransition,
      autoAdvance: currentScreen.auto_advance,
      autoDismiss: currentScreen.auto_dismiss,
      advanceOnExperimentLoad: currentScreen.advance_on_experiment_load,
      messageId: `${props.message_id}_${order}_${currentScreen.id}`,
      UTMTerm: props.utm_term,
      flowParams: flowParams,
      activeTheme: activeTheme,
      activeThemeId: activeThemeId,
      initialTheme: initialTheme,
      setActiveTheme: setActiveTheme,
      setInitialTheme: setInitialTheme,
      screenMultiSelects: multiSelects[currentScreen.id],
      setScreenMultiSelects: setScreenMultiSelects,
      activeMultiSelect: activeMultiSelects[currentScreen.id],
      setActiveMultiSelect: setActiveMultiSelect,
      activeSingleSelectSelections: activeSingleSelectSelections[currentScreen.id],
      setActiveSingleSelectSelection: setActiveSingleSelectSelection,
      textInputs: textInputs[currentScreen.id],
      setTextInput: setTextInput,
      pinnedSites: pinnedSites[currentScreen.id],
      setPinnedSite: setPinnedSite,
      contentToggleChecked: contentToggleChecked,
      setContentToggleChecked: setContentToggleChecked,
      negotiatedLanguage: negotiatedLanguage,
      langPackInstallPhase: langPackInstallPhase,
      forceHideStepsIndicator: currentScreen.force_hide_steps_indicator,
      ariaRole: props.ariaRole,
      requireAction: props.requireAction,
      aboveButtonStepsIndicator: currentScreen.above_button_steps_indicator,
      installedAddons: installedAddons,
      setInstalledAddons: setInstalledAddons,
      addonId: props.addonId,
      addonType: props.addonType,
      addonName: props.addonName,
      addonURL: props.addonURL,
      addonIconURL: props.addonIconURL,
      themeScreenshots: props.themeScreenshots,
      isRtamo: currentScreen.content.isRtamo,
      animationsPaused: animationsPaused,
      toggleAnimationsPaused: toggleAnimationsPaused
    }) : null;
  })));
};
const renderSingleSecondaryCTAButton = ({
  content,
  button,
  targetElement,
  position,
  handleAction,
  activeMultiSelect,
  textInputs,
  isArrayItem,
  index = null
}) => {
  let buttonStyling = button?.has_arrow_icon ? `secondary arrow-icon` : `secondary`;
  const isPrimary = button?.style === "primary";
  const isTextLink = !["split", "callout", "center-large", "card-stack"].includes(content.position) && content.tiles?.type !== "addons-picker" && !isPrimary;
  const isSplitButton = content.submenu_button?.attached_to === targetElement;
  let className = "secondary-cta";
  if (position) {
    className += ` ${position}`;
  }
  if (isSplitButton) {
    className += " split-button-container";
  }
  const computeDisabled = disabledValue => {
    if (disabledValue === "hasActiveMultiSelect") {
      if (!activeMultiSelect) {
        return true;
      }
      for (const key in activeMultiSelect) {
        if (activeMultiSelect[key]?.length > 0) {
          return false;
        }
      }
      return true;
    }
    if (disabledValue === "hasTextInput") {
      // For text input, we check if the user has entered any text in the
      // textarea(s) present on the screen.
      if (!textInputs) {
        return true;
      }
      return Object.values(textInputs).every(input => !input.isValid || input.value.trim().length === 0);
    }
    return disabledValue;
  };
  if (isTextLink) {
    buttonStyling += " text-link";
  }
  if (isPrimary) {
    buttonStyling = button?.has_arrow_icon ? `primary arrow-icon` : `primary`;
  }

  // We have to provide handleAction with the expected action here,
  // since the data doesn't actually exist in JSON content
  const shimmedHandleAction = event => {
    if (isArrayItem && button?.action) {
      return handleAction(event, button.action);
    }
    return handleAction(event);
  };
  let buttonId = "secondary_button";
  buttonId += index !== null ? `_${index}` : "";
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: className,
    key: targetElement
  }, /*#__PURE__*/external_React_default().createElement(Localized, {
    text: button?.text
  }, /*#__PURE__*/external_React_default().createElement("span", null)), /*#__PURE__*/external_React_default().createElement(Localized, {
    text: button?.label
  }, /*#__PURE__*/external_React_default().createElement("button", {
    id: buttonId,
    className: buttonStyling,
    value: targetElement,
    disabled: computeDisabled(button?.disabled),
    onClick: shimmedHandleAction
  })), isSplitButton ? /*#__PURE__*/external_React_default().createElement(SubmenuButton, {
    content: content,
    handleAction: handleAction
  }) : null);
};
const SecondaryCTA = props => {
  const {
    content,
    position
  } = props;
  const targetElement = position ? `secondary_button_${position}` : "secondary_button";
  const buttonData = content[targetElement];
  if (!buttonData) {
    return null;
  }
  const buttons = external_React_default().useMemo(() => Array.isArray(buttonData) ? buttonData : [buttonData], [buttonData]);
  const [visibleButtons, setVisibleButtons] = external_React_default().useState([]);
  external_React_default().useEffect(() => {
    (async () => {
      const filteredButtons = [];
      for (const button of buttons) {
        // No targeting, show by default for backwards compatibility
        if (!button?.targeting) {
          filteredButtons.push(button);
          continue;
        }
        try {
          const shouldShowButton = await window.AWEvaluateAttributeTargeting(button.targeting);
          if (shouldShowButton) {
            filteredButtons.push(button);
          }
        } catch (e) {
          console.error("SecondaryCTA targeting failed:", button.targeting, e);
        }
      }
      setVisibleButtons(filteredButtons);
    })();
  }, [buttons]);
  if (!visibleButtons.length) {
    return null;
  }
  if (Array.isArray(buttonData)) {
    return /*#__PURE__*/external_React_default().createElement("div", {
      className: "secondary-buttons-top-container"
    }, visibleButtons.map((button, index) => renderSingleSecondaryCTAButton({
      content,
      button,
      targetElement: `${targetElement}_${index}`,
      position,
      handleAction: props.handleAction,
      activeMultiSelect: props.activeMultiSelect,
      textInputs: props.textInputs,
      isArrayItem: true,
      index
    })));
  }
  return renderSingleSecondaryCTAButton({
    content,
    button: visibleButtons[0],
    targetElement,
    position,
    handleAction: props.handleAction,
    activeMultiSelect: props.activeMultiSelect,
    textInputs: props.textInputs,
    isArrayItem: false
  });
};
const StepsIndicator = props => {
  let steps = [];
  for (let i = 0; i < props.totalNumberOfScreens; i++) {
    let className = `${i === props.order ? "current" : ""} ${i < props.order ? "complete" : ""}`;
    steps.push(/*#__PURE__*/external_React_default().createElement("div", {
      key: i,
      className: `indicator ${className}`,
      role: "presentation"
    }));
  }
  return steps;
};
const ProgressBar = ({
  step,
  previousStep,
  totalNumberOfScreens
}) => {
  const [progress, setProgress] = external_React_default().useState(previousStep / totalNumberOfScreens);
  (0,external_React_namespaceObject.useEffect)(() => {
    // We don't need to hook any dependencies because any time the step changes,
    // the screen's entire DOM tree will be re-rendered.
    setProgress(step / totalNumberOfScreens);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: "indicator",
    role: "presentation",
    style: {
      "--progress-bar-progress": `${progress * 100}%`
    }
  });
};
class WelcomeScreen extends (external_React_default()).PureComponent {
  constructor(props) {
    super(props);
    this.handleAction = this.handleAction.bind(this);
  }
  handleOpenURL(action, flowParams, UTMTerm) {
    let {
      type,
      data
    } = action;
    if (type === "SHOW_FIREFOX_ACCOUNTS") {
      let params = {
        ...BASE_PARAMS,
        utm_term: `${UTMTerm}-screen`
      };
      if (action.addFlowParams && flowParams) {
        params = {
          ...params,
          ...flowParams
        };
      }
      data = {
        ...data,
        extraParams: {
          ...params,
          ...data?.extraParams
        }
      };
    } else if (type === "OPEN_URL") {
      let url = new URL(data.args);
      addUtmParams(url, `${UTMTerm}-screen`);
      if (action.addFlowParams && flowParams) {
        url.searchParams.append("device_id", flowParams.deviceId);
        url.searchParams.append("flow_id", flowParams.flowId);
        url.searchParams.append("flow_begin_time", flowParams.flowBeginTime);
      }
      data = {
        ...data,
        args: url.toString()
      };
    }
    return MultiStageUtils.handleUserAction({
      type,
      data
    });
  }
  async handleMigrationIfNeeded(action, props) {
    const hasMigrate = a => a.type === "SHOW_MIGRATION_WIZARD" || a.type === "MULTI_ACTION" && a.data?.actions?.some(hasMigrate);
    if (hasMigrate(action)) {
      await window.AWWaitForMigrationClose();
      MultiStageUtils.sendActionTelemetry(props.messageId, "migrate_close", "CLICK_BUTTON");
    }
  }
  applyThemeIfNeeded(action, event) {
    if (!action.theme) {
      return;
    }
    const themeToUse = action.theme === "<event>" ? event.currentTarget.value : this.props.initialTheme || action.theme;
    this.props.setActiveTheme(themeToUse);
    window.AWSelectTheme(themeToUse);
  }
  handlePickerAction(value) {
    const tileGroups = Array.isArray(this.props.content.tiles) ? this.props.content.tiles : [this.props.content.tiles];
    for (const tile of tileGroups) {
      if (!tile?.data) {
        continue;
      }
      for (const opt of tile.data) {
        if (opt.id === value) {
          MultiStageUtils.handleUserAction(opt.action);
          return;
        }
      }
    }
  }
  resolveActionFromContent(value, event, props) {
    if (["submenu_button", "more_button", "tile_button"].includes(value) && event.action) {
      return event.action;
    }
    const {
      content
    } = props;
    const targetContent = content[value] || content.tiles || content.languageSwitcher;
    if (!targetContent) {
      return null;
    }
    if (Array.isArray(targetContent)) {
      for (const tile of targetContent) {
        const matchedTile = tile.data.find(t => t.id === value);
        if (matchedTile?.action) {
          return matchedTile.action;
        }
      }
      return null;
    }
    return targetContent.action ?? null;
  }
  async handleAction(event, providedAction = null) {
    const {
      props
    } = this;
    const value = event.currentTarget.value ?? event.currentTarget.getAttribute("value");
    const source = event.source || value;
    let action = providedAction || this.resolveActionFromContent(value, event, props);
    let actionResult;
    if (!action) {
      console.error("Failed to resolve action");
      return actionResult;
    }
    action = JSON.parse(JSON.stringify(action));
    const context = {};
    if (action.collectContentToggleState) {
      context.contentToggleState = props.contentToggleChecked;
    }
    MultiStageUtils.sendActionTelemetry(props.messageId, source, event.name, context);
    if (value === "dismiss_button" && !event.name || action.sendDismissTelemetry) {
      MultiStageUtils.sendDismissTelemetry(props.messageId, source);
    }
    if (action.collectSelect) {
      this.setMultiSelectActions(action);
    }
    if (action.collectTextInput && Object.values(props.textInputs).length) {
      this.setTextInputActions(action);
    }
    if (["OPEN_URL", "SHOW_FIREFOX_ACCOUNTS"].includes(action.type)) {
      this.handleOpenURL(action, props.flowParams, props.UTMTerm);
    } else if (action.type === "INSTALL_ADDON_FROM_URL") {
      const url = props.addonURL && props.isRtamo ? props.addonURL : action.data?.url;
      // Set add-on url in action.data.url property from JSON
      action.data = {
        ...action.data,
        url
      };
      MultiStageUtils.handleUserAction(action);
    } else if (action.type) {
      let actionPromise = MultiStageUtils.handleUserAction(action);
      if (action.needsAwait) {
        actionResult = await actionPromise;
      }
      if (action.type === "FXA_SIGNIN_FLOW") {
        MultiStageUtils.sendActionTelemetry(props.messageId, actionResult ? "sign_in" : "sign_in_cancel", "FXA_SIGNIN_FLOW");
      }
      // Wait until migration closes to complete the action
      await this.handleMigrationIfNeeded(action, props);
    }

    // A special tiles.action.theme value indicates we should use the event's value vs provided value.
    this.applyThemeIfNeeded(action, event);
    if (action.picker) {
      this.handlePickerAction(value);
    }

    // If the action has persistActiveTheme: true, we set the initial theme to the currently active theme
    // so that it can be reverted to in the event that the user navigates away from the screen
    if (action.persistActiveTheme) {
      this.props.setInitialTheme(this.props.activeTheme);
    }

    // `navigate`, `goBack` and `dismiss` can be true/false/undefined, or they can be a
    // string "actionResult" in which case we should use the actionResult
    // (boolean resolved by handleUserAction)
    const shouldDoBehavior = behavior => {
      if (behavior !== "actionResult") {
        return behavior;
      }
      if (action.needsAwait) {
        return actionResult;
      }
      console.error("actionResult is only supported for actions with needsAwait");
      return false;
    };
    if (shouldDoBehavior(action.navigate)) {
      props.navigate(action.goBack);
    }

    // Used by FeatureCallout to advance screens by re-rendering the whole
    // wrapper, updating anchor, page_event_listeners, etc. `navigate` only
    // updates the inner content. Only implemented by FeatureCallout.
    if (action.advance_screens) {
      if (shouldDoBehavior(action.advance_screens.behavior ?? true)) {
        window.AWAdvanceScreens?.(action.advance_screens);
      }
    }
    if (shouldDoBehavior(action.dismiss)) {
      window.AWFinish();
    }
    return actionResult;
  }
  setMultiSelectActions(action) {
    let {
      props
    } = this;
    // Populate MULTI_ACTION data actions property with selected checkbox
    // actions from tiles data
    if (action.type !== "MULTI_ACTION") {
      console.error("collectSelect is only supported for MULTI_ACTION type actions");
      action.type = "MULTI_ACTION";
    }
    if (!Array.isArray(action.data?.actions)) {
      console.error("collectSelect is only supported for MULTI_ACTION type actions with an array of actions");
      action.data = {
        actions: []
      };
    }

    // Prepend the multi-select actions to the CTA's actions array, but keep
    // the actions in the same order they appear in. This way the CTA action
    // can go last, after the multi-select actions are processed. For example,
    // 1. checkbox action 1
    // 2. checkbox action 2
    // 3. radio action
    // 4. CTA action (which perhaps depends on the radio action)
    // Note, this order is only guaranteed if action.data has the
    // `orderedExecution` flag set to true.
    let multiSelectActions = [];
    const processTile = (tile, tileIndex) => {
      if (tile?.type !== "multiselect" || !Array.isArray(tile.data)) {
        return;
      }
      const multiSelectId = `tile-${tileIndex}`;
      const activeSelections = props.activeMultiSelect?.[multiSelectId] || [];
      for (const checkbox of tile.data) {
        let checkboxAction;
        if (activeSelections.includes(checkbox.id)) {
          checkboxAction = checkbox.checkedAction ?? checkbox.action;
        } else {
          checkboxAction = checkbox.uncheckedAction;
        }
        if (checkboxAction) {
          multiSelectActions.push(checkboxAction);
        }
      }
    };

    // Process tiles (this may be a single tile object or an array consisting of
    // tile objects)
    if (props.content?.tiles) {
      if (Array.isArray(props.content.tiles)) {
        props.content.tiles.forEach(processTile);
      } else {
        // Handle case where tiles is a single tile object
        processTile(props.content.tiles, 0);
      }
    }

    // Prepend the collected multi-select actions to the CTA's actions array
    action.data.actions.unshift(...multiSelectActions);
    for (const value of Object.values(props.activeMultiSelect || {})) {
      // Send telemetry with selected checkbox ids
      MultiStageUtils.sendActionTelemetry(props.messageId, value.flat(), "SELECT_CHECKBOX");
    }
  }
  setTextInputActions(action) {
    let {
      props
    } = this;
    if (action.type !== "MULTI_ACTION") {
      console.error("collectTextInput is only supported for MULTI_ACTION type actions");
      action.type = "MULTI_ACTION";
    }
    if (!Array.isArray(action.data?.actions)) {
      console.error("collectTextInput is only supported for MULTI_ACTION type actions with an array of actions");
      action.data = {
        actions: []
      };
    }
    const collectedActions = [];

    // If there is no character_limit, we still need to limit the size of the
    // input to avoid sending huge payloads. We'll go with 8KB.
    const truncateToByteSize = (str, maxBytes) => {
      const encoder = new TextEncoder();
      const encoded = encoder.encode(str);
      if (encoded.length <= maxBytes) {
        return str;
      }
      let end = maxBytes;
      // Step back until we find a valid UTF-8 start byte
      while (end > 0 && (encoded[end] & 0b11000000) === 0b10000000) {
        end--; // this is a continuation byte
      }
      return new TextDecoder().decode(encoded.subarray(0, end));
    };
    const processTile = (tile, tileIndex) => {
      if (tile?.type !== "textarea" || !tile.data) {
        return;
      }
      const inputId = tile.data.id || `tile-${tileIndex}`;
      const inputData = props.textInputs[inputId];
      if (inputData?.isValid && inputData.value.trim().length) {
        if (tile.data.action) {
          collectedActions.push(tile.data.action);
        }
        MultiStageUtils.sendActionTelemetry(props.messageId, inputId, "TEXT_INPUT", {
          value: truncateToByteSize(inputData.value, 8192)
        });
      }
    };
    if (props.content?.tiles) {
      if (Array.isArray(props.content.tiles)) {
        for (const [index, tile] of props.content.tiles.entries()) {
          processTile(tile, index);
        }
      } else {
        processTile(props.content.tiles, 0);
      }
    }
    action.data.actions.unshift(...collectedActions);
  }
  render() {
    return /*#__PURE__*/external_React_default().createElement(MultiStageProtonScreen, {
      content: this.props.content,
      id: this.props.id,
      order: this.props.order,
      previousOrder: this.props.previousOrder,
      activeTheme: this.props.activeTheme,
      activeThemeId: this.props.activeThemeId,
      installedAddons: this.props.installedAddons,
      screenMultiSelects: this.props.screenMultiSelects,
      setScreenMultiSelects: this.props.setScreenMultiSelects,
      activeMultiSelect: this.props.activeMultiSelect,
      setActiveMultiSelect: this.props.setActiveMultiSelect,
      activeSingleSelectSelections: this.props.activeSingleSelectSelections,
      setActiveSingleSelectSelection: this.props.setActiveSingleSelectSelection,
      textInputs: this.props.textInputs,
      setTextInput: this.props.setTextInput,
      pinnedSites: this.props.pinnedSites,
      setPinnedSite: this.props.setPinnedSite,
      contentToggleChecked: this.props.contentToggleChecked,
      setContentToggleChecked: this.props.setContentToggleChecked,
      totalNumberOfScreens: this.props.totalNumberOfScreens,
      appAndSystemLocaleInfo: this.props.appAndSystemLocaleInfo,
      negotiatedLanguage: this.props.negotiatedLanguage,
      langPackInstallPhase: this.props.langPackInstallPhase,
      handleAction: this.handleAction,
      messageId: this.props.messageId,
      isFirstScreen: this.props.isFirstScreen,
      isLastScreen: this.props.isLastScreen,
      isSingleScreen: this.props.isSingleScreen,
      startsWithCorner: this.props.startsWithCorner,
      autoAdvance: this.props.autoAdvance,
      autoDismiss: this.props.autoDismiss,
      advanceOnExperimentLoad: this.props.advanceOnExperimentLoad,
      navigate: this.props.navigate,
      forceHideStepsIndicator: this.props.forceHideStepsIndicator,
      ariaRole: this.props.ariaRole,
      requireAction: this.props.requireAction,
      aboveButtonStepsIndicator: this.props.aboveButtonStepsIndicator,
      addonId: this.props.addonId,
      addonType: this.props.addonType,
      addonName: this.props.addonName,
      addonURL: this.props.addonURL,
      addonIconURL: this.props.addonIconURL,
      themeScreenshots: this.props.themeScreenshots,
      isRtamo: this.props.content.isRtamo,
      animationsPaused: this.props.animationsPaused,
      toggleAnimationsPaused: this.props.toggleAnimationsPaused
    });
  }
}
;// ./content-src/components/MultistageWithDismiss.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




function MultistageWithDismiss({
  config,
  handleDismiss,
  handleBlock
}) {
  function onDismiss() {
    handleBlock?.();
    handleDismiss?.();
  }

  // The card-stack template has its own inline dismiss button, so it doesn't
  // need the corner one.
  const isCardStack = config.screens?.[0]?.content?.position === "card-stack";
  const transitions = config.transitions ?? false;
  const animateCardStack = isCardStack && transitions;
  const [isExiting, setIsExiting] = (0,external_React_namespaceObject.useState)(false);
  const exitTimeout = (0,external_React_namespaceObject.useRef)(null);
  (0,external_React_namespaceObject.useEffect)(() => {
    if (!animateCardStack) {
      return undefined;
    }
    const finish = window.AWFinish;
    window.AWFinish = () => {
      if (exitTimeout.current) {
        return;
      }
      setIsExiting(true);
      exitTimeout.current = setTimeout(finish, CARD_STACK_TRANSITION_OUT_TIME);
    };
    return () => {
      window.AWFinish = finish;
      clearTimeout(exitTimeout.current);
      exitTimeout.current = null;
    };
  }, [animateCardStack]);
  const wrapperClasses = ["multistage-newtab-wrapper"];
  if (animateCardStack) {
    wrapperClasses.push("card-stack-animated");
  }
  if (isExiting) {
    wrapperClasses.push("card-stack-exiting");
  }
  return /*#__PURE__*/external_React_default().createElement("div", {
    className: wrapperClasses.join(" "),
    style: config.wrapper_content_style ? MultiStageUtils.getValidStyle(config.wrapper_content_style, ["height"]) : {
      height: "500px"
    }
  }, isCardStack ? null : /*#__PURE__*/external_React_default().createElement("moz-button", {
    type: "icon ghost",
    size: "small",
    iconsrc: "chrome://global/skin/icons/close.svg",
    "data-l10n-id": "newtab-activation-window-message-dismiss-button",
    onClick: onDismiss
  }), /*#__PURE__*/external_React_default().createElement(MultiStageAboutWelcome, {
    defaultScreens: config.screens,
    message_id: config.id,
    transitions: transitions,
    backdrop: config.backdrop,
    ariaRole: "dialog",
    startScreen: 0,
    updateHistory: false
  }));
}
;// ./content-src/asrouter-newtab-multistage.jsx
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */




window.mountMultistageMessage = function mountMultistageMessage(container, props) {
  const {
    messageData,
    handleDismiss,
    handleBlock,
    handleClose
  } = props;
  const config = messageData.content;
  const impressionListeners = new AbortController();
  // Outcome of each screen that has a primary button, keyed by screen id:
  // "completed" (primary button clicked)
  // "skipped" (secondary button clicked)
  // "expired" (dismissed without either)
  const completionStatus = {};
  let currentScreenId = null;
  let dismissSent = false;
  const sendTelemetry = data => window.ASRouterMessage({
    type: "AS_ROUTER_TELEMETRY_USER_EVENT",
    data: {
      ...data,
      action: "newtab_message_user_event"
    }
  });
  const trackCards = (screens, shownScreens) => {
    const shownIds = new Set(shownScreens.map(({
      id
    }) => id));
    for (const {
      id,
      content
    } of screens) {
      if (!shownIds.has(id)) {
        delete completionStatus[id];
      } else if (content?.primary_button) {
        completionStatus[id] ??= "expired";
      }
    }
  };
  const trackTelemetry = data => {
    if (data.event === "IMPRESSION") {
      currentScreenId = data.event_context?.screen_id ?? null;
    } else if (data.event === "CLICK_BUTTON" && currentScreenId in completionStatus) {
      if (data.event_context?.source === "primary_button") {
        completionStatus[currentScreenId] = "completed";
      } else if (data.event_context?.source === "secondary_button") {
        completionStatus[currentScreenId] = "skipped";
      }
    }
  };
  const sendDismissTelemetry = () => {
    if (dismissSent) {
      return;
    }
    dismissSent = true;
    const completionCount = Object.values(completionStatus).filter(cardStatus => cardStatus === "completed").length;
    sendTelemetry({
      event: "DISMISS",
      event_context: {
        source: "newtab",
        page: "about:newtab",
        reason: completionCount ? "engaged" : "not_engaged",
        completion_status: completionStatus,
        completion_count: completionCount
      },
      message_id: messageData.id
    });
  };
  const awHandlers = {
    AWEvaluateScreenTargeting: async screens => {
      const filtered = await window.ASRouterMessage({
        type: "AW_EVALUATE_SCREEN_TARGETING",
        data: screens
      });
      trackCards(screens, filtered ?? screens);
      return filtered;
    },
    AWGetFeatureConfig: () => config,
    AWFinish: () => {
      sendDismissTelemetry();
      handleClose();
    },
    AWSendToParent: (handlerName, data) => window.ASRouterMessage({
      type: "USER_ACTION",
      data
    }),
    AWAddScreenImpression: screenObj => {
      window.ASRouterMessage({
        type: "AW_ADD_SCREEN_IMPRESSION",
        data: screenObj
      });
    },
    AWSendEventTelemetry: data => {
      trackTelemetry(data);
      if (data.event !== "IMPRESSION" || document.visibilityState === "visible") {
        sendTelemetry(data);
      } else {
        document.addEventListener("visibilitychange", () => sendTelemetry(data), {
          once: true,
          signal: impressionListeners.signal
        });
      }
    },
    AWGetSelectedTheme: () => Promise.resolve(),
    AWGetActiveThemeId: async () => {
      try {
        return await window.ASRouterMessage({
          type: "AW_GET_ACTIVE_THEME_ID"
        });
      } catch {
        return "";
      }
    },
    AWGetInstalledAddons: () => Promise.resolve(),
    AWWaitForMigrationClose: () => window.ASRouterMessage({
      type: "AW_WAIT_FOR_MIGRATION_CLOSE"
    })
  };
  for (const [handlerName, fn] of Object.entries(awHandlers)) {
    window[handlerName] = fn;
  }
  const root = (0,external_ReactDOM_namespaceObject.createRoot)(container);
  root.render(/*#__PURE__*/external_React_default().createElement(MultistageWithDismiss, {
    config: config,
    handleDismiss: handleDismiss,
    handleBlock: handleBlock
  }));
  return function cleanup() {
    impressionListeners.abort();
    root.unmount();
    for (const handlerName of Object.keys(awHandlers)) {
      delete window[handlerName];
    }
  };
};
})();

/******/ })()
;