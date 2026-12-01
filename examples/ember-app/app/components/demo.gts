import Component from '@glimmer/component';
import { service } from '@ember/service';
import type Owner from '@ember/owner';
import OrderEditor from 'example-ember-app/components/order-editor';
import { ORDER } from 'example-ember-app/data';
import type { Order } from 'example-ember-app/schemas';
import type Store from 'example-ember-app/services/store';

export default class Demo extends Component {
  @service declare store: Store;

  order: Order;

  constructor(owner: Owner, args: object) {
    super(owner, args);
    this.order = this.store.push<Order>(ORDER);
  }

  <template><OrderEditor @order={{this.order}} /></template>
}
