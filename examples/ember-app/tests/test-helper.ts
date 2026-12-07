import '@warp-drive/ember/install'
import Application from 'example-ember-app/app'
import config from 'example-ember-app/config/environment'
import * as QUnit from 'qunit'
import { setApplication } from '@ember/test-helpers'
import { configure } from '@harnessed-ts/core'
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
import { setup } from 'qunit-dom'
import { start as qunitStart, setupEmberOnerrorValidation } from 'ember-qunit'

// The harness matchers and the `should` assertions, once for all test files.
install(QUnit)
configure({ testIdAttribute: 'data-test-*', retryAssertions: true })

export function start() {
  setApplication(Application.create(config.APP))

  setup(QUnit.assert)
  setupEmberOnerrorValidation()

  qunitStart()
}
