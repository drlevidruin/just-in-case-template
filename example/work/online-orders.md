# Online orders

> Made-up example

## What it is
Customers order and pay online for the next day.

| | |
|---|---|
| Who uses it | Customers and staff |
| Who can sign in | Dana and Lee. Lee: (212) 555-0151 |
| Address or place | orders.example.com. Staff: orders.example.com/office |
| What can wait | New photos, wording and menu changes |

## Is it working?
1. Open orders.example.com. You should see the menu and a day to choose.
2. Open orders.example.com/office. Lee has the sign-in.
3. Open "Today." It lists today's orders.

Stop there. Do not press anything that refunds, cancels or saves.

## The day
| | |
|---|---|
| 5 AM | The order list prints on the shop computer |
| 8 PM | Orders for the next day close |
| Friday noon | Orders for Sunday close |

## If something is wrong

### No list printed
Print "Today" from the office page on any computer. Then check the printer for paper. If the light on the shop computer is off, see "The shop computer."

### A customer paid but is not on the list
Ask for their receipt and check the date on it. Bake the order, and tell Pat to look for the payment.

### The page will not open
Take orders by phone at (212) 555-0142 and write them on the order pad. For today's orders, use the list printed at 5 AM. If there is none, call Pat at (212) 555-0152 to look at the payments.

Ask Pat if the website bill was declined. See "Bills to keep paid." If it was paid, give Claude the fix message below. See "Working with the AI helper."

### Nobody can sign in
Use the help link on the website company's sign-in page, and ask how Fields Bakery gets its own sign-in. A reset link may go to dana@example.com. See "How to get in."

## Who to call
| | |
|---|---|
| Everyday questions | Lee, (212) 555-0151. Payments: Pat, (212) 555-0152 |
| It is broken | Lee, with Claude |
| The company that runs it | The help link on its sign-in page |

## Where things are
| | |
|---|---|
| Records | Orders: the office page. Payments: the card company's website, where Pat signs in |
| Settings | The office page |
| Instructions or code | Dana's GitHub account, in "bakery-orders" |

## Message to the AI helper: check
```text
I'm not technical, and Dana Fields isn't available. Is the online ordering at
Fields Bakery working today? Customers use orders.example.com. Staff use
orders.example.com/office, where "Today" lists today's orders.

Only look, one step at a time. Change, send, refund and delete nothing. Don't
open private customer or payment records. Never ask me for a password. Then
tell me: working, not working, or can't tell.
```

## Message to the AI helper: fix
```text
I'm not technical, and Dana Fields isn't available. Something is wrong with
the online ordering at Fields Bakery, at orders.example.com and
orders.example.com/office. The code is in Dana's GitHub account, in
bakery-orders. What I see, and since when: (type it here, with no customer
names).

First find the cause and change nothing. Tell me in plain English what is
wrong, what you would change, what could go wrong and how to undo it. Wait
for my typed yes before each change.

Don't message customers, refund money or delete anything. Don't open private
customer or payment records. Never ask me for a password. Nothing automatic
may message anyone on Shabbos or Yom Tov.
```
