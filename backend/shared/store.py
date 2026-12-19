"""Thin DynamoDB helpers over the low-level client (needed for transactions)."""
from decimal import Decimal
from boto3.dynamodb.types import TypeSerializer, TypeDeserializer
from . import aws

_ser, _de = TypeSerializer(), TypeDeserializer()


def ser(d):
    return {k: _ser.serialize(v) for k, v in d.items()}


def _plain(v):
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, list):
        return [_plain(x) for x in v]
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    if isinstance(v, set):
        return {_plain(x) for x in v}
    return v


def de(item):
    return _plain({k: _de.deserialize(v) for k, v in item.items()}) if item else None


def pk(room):
    return f"ROOM#{room}"


def get(room, sk, consistent=True):
    r = aws.client("dynamodb").get_item(
        TableName=aws.table_name(), Key=ser({"PK": pk(room), "SK": sk}), ConsistentRead=consistent
    )
    return de(r.get("Item"))


def put(item, condition=None):
    kw = {"ConditionExpression": condition} if condition else {}
    aws.client("dynamodb").put_item(TableName=aws.table_name(), Item=ser(item), **kw)


def update(room, sk, expr, values=None, condition=None, names=None, return_item=False):
    kw = {}
    if condition:
        kw["ConditionExpression"] = condition
    if values:
        kw["ExpressionAttributeValues"] = ser(values)
    if names:
        kw["ExpressionAttributeNames"] = names
    response = aws.client("dynamodb").update_item(
        ReturnValues="ALL_NEW" if return_item else "NONE",
        TableName=aws.table_name(), Key=ser({"PK": pk(room), "SK": sk}), UpdateExpression=expr, **kw
    )
    if return_item:
        return de(response["Attributes"])


def delete(room, sk):
    aws.client("dynamodb").delete_item(TableName=aws.table_name(), Key=ser({"PK": pk(room), "SK": sk}))


def query_prefix(room, prefix, consistent=True):
    out, start = [], None
    while True:
        kw = {"ExclusiveStartKey": start} if start else {}
        r = aws.client("dynamodb").query(
            TableName=aws.table_name(),
            KeyConditionExpression="PK = :p AND begins_with(SK, :s)",
            ExpressionAttributeValues=ser({":p": pk(room), ":s": prefix}),
            ConsistentRead=consistent,
            **kw,
        )
        out += [de(i) for i in r.get("Items", [])]
        start = r.get("LastEvaluatedKey")
        if not start:
            return out


def is_conditional_failure(exc):
    return getattr(exc, "response", {}).get("Error", {}).get("Code") == "ConditionalCheckFailedException"
