import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';
import { click, fillIn, render } from '@ember/test-helpers';
import NewOrderForm from 'example-ember-app/components/new-order-form';

module('Integration | a Formwright form with generated validators', function (hooks) {
  setupRenderingTest(hooks);

  test('a valid order shows no error', async function (assert) {
    await render(<template><NewOrderForm /></template>);
    await click('button[type="submit"]');
    assert.dom('[aria-invalid="true"]').doesNotExist();
  });

  test('a ZIP that breaks the contract pattern shows an error on that field', async function (assert) {
    await render(<template><NewOrderForm /></template>);
    await fillIn('input[name$="zip"]', '123');
    await click('button[type="submit"]');
    assert.dom('input[name$="zip"]').hasAttribute('aria-invalid', 'true');
    assert.dom('input[name$="city"]').doesNotHaveAttribute('aria-invalid', 'true');
  });

  test('a note longer than the contract maxLength shows an error', async function (assert) {
    await render(<template><NewOrderForm /></template>);
    await fillIn('input[name$="note"]', 'x'.repeat(21));
    await click('button[type="submit"]');
    assert.dom('input[name$="note"]').hasAttribute('aria-invalid', 'true');
  });
});
