import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';
import { click, findAll, render, settled } from '@ember/test-helpers';
import { Money } from '@millwork-ts/core';
import { Bank, Card } from 'example-ember-app/shapes';
import { checkout } from '@millwork-ts/warp-drive';
import AddressLine from 'example-ember-app/components/address-line';
import KeptAddress from 'example-ember-app/components/kept-address';
import OrderEditor from 'example-ember-app/components/order-editor';
import { INVOICE, ORDER } from 'example-ember-app/data';
import type { Invoice, Order } from 'example-ember-app/schemas';
import type Store from 'example-ember-app/services/store';

const paymentText = (payment: Card | Bank | undefined) =>
  payment instanceof Card ? payment.last4 : payment?.iban;

module('Integration | reactivity of shapes and values', function (hooks) {
  setupRenderingTest(hooks);

  function store(owner: { lookup(name: string): unknown }) {
    return owner.lookup('service:store') as Store;
  }

  test('the template reads a value and a shape from the record', async function (assert) {
    const order = store(this.owner).push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    assert.dom('[data-test-total]').hasText('19.99');
    assert.dom('[data-test-city]').hasText('Toronto');
    assert.dom('[data-test-address]').hasText('Toronto M5V');
    assert.dom('[data-test-dirty]').hasText('- -');
  });

  test('a value write (record.total) updates the DOM', async function (assert) {
    const order = store(this.owner).push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    await click('[data-test-raise]');
    assert.dom('[data-test-total]').hasText('42.00');
    assert.dom('[data-test-dirty]').hasText('- record');
  });

  test('a shape write updates the DOM, also in a child component that gets the shape', async function (assert) {
    const order = store(this.owner).push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    await click('[data-test-move]');
    assert.dom('[data-test-city]').hasText('Ottawa');
    assert.dom('[data-test-address]').hasText('Ottawa M5V');
    assert.dom('[data-test-dirty]').hasText('address record');
  });

  test('a shape that a component keeps in a field renders again after a write', async function (assert) {
    const order = store(this.owner).push<Order>(ORDER);
    const address = order.shipTo;
    await render(<template><KeptAddress @address={{address}} /></template>);
    assert.dom('[data-test-kept]').hasText('Toronto');
    address.city = 'Ottawa';
    await settled();
    assert.dom('[data-test-kept]').hasText('Ottawa');
    order.rollbackAttributes();
    await settled();
    assert.dom('[data-test-kept]').hasText('Toronto');
  });

  test('rollback of one path, and of the record, updates the DOM', async function (assert) {
    const order = store(this.owner).push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    await click('[data-test-move]');
    await click('[data-test-revert-city]');
    assert.dom('[data-test-city]').hasText('Toronto');
    assert.dom('[data-test-dirty]').hasText('- -');

    await click('[data-test-move]');
    await click('[data-test-raise]');
    await click('[data-test-revert-all]');
    assert.dom('[data-test-total]').hasText('19.99');
    assert.dom('[data-test-address]').hasText('Toronto M5V');
    assert.dom('[data-test-dirty]').hasText('- -');
  });

  test('a push from the server updates the DOM', async function (assert) {
    const s = store(this.owner);
    const order = s.push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    s.push({
      data: {
        type: 'order',
        id: '1',
        attributes: {
          total: { amount: '7.50', currency: 'USD' },
          shipTo: { city: 'Halifax', zip: 'B3H' },
        },
      },
    });
    await settled();
    assert.dom('[data-test-total]').hasText('7.50');
    assert.dom('[data-test-address]').hasText('Halifax B3H');
  });

  test('Polaris: an edit on the checkout copy updates the DOM', async function (assert) {
    const invoice = store(this.owner).push<Invoice>(INVOICE);
    const editable = await checkout(invoice);
    await render(
      <template>
        <p data-test-invoice>{{editable.total.currency}} <AddressLine @address={{editable.billTo}} /></p>
        <p data-test-remote><AddressLine @address={{invoice.billTo}} /></p>
      </template>,
    );
    assert.dom('[data-test-invoice]').hasText('CAD Montreal H2X');
    editable.billTo.city = 'Quebec';
    editable.total = Money.fromDecimal('5.00', 'EUR');
    await settled();
    assert.dom('[data-test-invoice]').hasText('EUR Quebec H2X');
    assert.dom('[data-test-remote]').hasText('Montreal H2X', 'the immutable record keeps the remote state');
    editable.billTo.rollback();
    await settled();
    assert.dom('[data-test-invoice]').hasText('EUR Montreal H2X');
  });

  test('a shape array renders again after add, remove, a member edit and rollback', async function (assert) {
    const order = store(this.owner).push<Order>(ORDER);
    await render(
      <template>
        <ul>{{#each order.items as |item|}}<li data-test-item>{{item.sku}}{{item.qty}}</li>{{/each}}</ul>
      </template>,
    );
    const items = () => findAll('[data-test-item]').map((li) => li.textContent);
    assert.deepEqual(items(), ['a1', 'b2']);
    order.items.add({ sku: 'c', qty: 3 });
    order.items.remove('a');
    order.items[0]!.qty = 5;
    await settled();
    assert.deepEqual(items(), ['b5', 'c3']);
    order.items.rollback();
    await settled();
    assert.deepEqual(items(), ['a1', 'b2']);
  });

  test('a whole-object write to a polymorphic shape renders the new class', async function (assert) {
    const order = store(this.owner).push<Order>(ORDER);
    await render(
      <template>
        <p data-test-payment>{{paymentText order.payment}}</p>
      </template>,
    );
    assert.dom('[data-test-payment]').hasText('4242');
    order.payment = new Bank({ iban: 'DE89' });
    await settled();
    assert.dom('[data-test-payment]').hasText('DE89');
    assert.true(order.hasDirtyAttributes);
  });

  test('the app gets a legacy @attr transform for each core codec (app-js)', function (assert) {
    const transform = this.owner.lookup('transform:money') as {
      deserialize(raw: unknown, options: object): Money | undefined;
    };
    const money = transform.deserialize({ amount: '1.50', currency: 'USD' }, { wire: 'decimal' });
    assert.strictEqual(money?.toDecimalString(), '1.50');
  });
});
