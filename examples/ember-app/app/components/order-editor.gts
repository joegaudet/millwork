import Component from '@glimmer/component';
import { on } from '@ember/modifier';
import { Button } from '@ember-joinery/ember';
import { Money } from '@millwork-ts/core';
import AddressLine from 'example-ember-app/components/address-line';
import type { Order } from 'example-ember-app/schemas';

export default class OrderEditor extends Component<{ Args: { order: Order } }> {
  get total() {
    return this.args.order.total.toDecimalString();
  }

  raise = () => {
    this.args.order.total = Money.fromDecimal('42.00', 'USD');
  };

  move = () => {
    this.args.order.shipTo.city = 'Ottawa';
  };

  revertCity = () => {
    this.args.order.shipTo.rollback(['city']);
  };

  revertAll = () => {
    this.args.order.rollbackAttributes();
  };

  <template>
    <section data-test-order-editor>
      <h1>Order #{{@order.id}}</h1>
      <dl>
        <dt>Total</dt>
        <dd data-test-total>{{this.total}}</dd>
        <dt>City</dt>
        <dd data-test-city>{{@order.shipTo.city}}</dd>
        <dt>Ship to</dt>
        <dd><AddressLine @address={{@order.shipTo}} /></dd>
        <dt>Changed</dt>
        <dd data-test-dirty>{{if @order.shipTo.isDirty "address" "-"}}
          {{if @order.hasDirtyAttributes "record" "-"}}</dd>
      </dl>
      <Button data-test-raise {{on "click" this.raise}}>Raise total</Button>
      <Button data-test-move {{on "click" this.move}}>Move to Ottawa</Button>
      <Button data-test-revert-city {{on "click" this.revertCity}}>Revert city</Button>
      <Button data-test-revert-all {{on "click" this.revertAll}}>Revert all</Button>
    </section>
  </template>
}
