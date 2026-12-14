.class public final reverse
.super java/lang/Object

.method public <init>()V
    .limit stack 1
    .limit locals 1
    aload 0
    invokespecial java/lang/Object/<init>()V
    return
.end method

.method public static main(LImmutableIntArray;I)LImmutableIntArray;
    .limit stack 16
    .limit locals 21
    iconst_0
    newarray int
    invokestatic ImmutableIntArray/of([I)LImmutableIntArray;
    astore 2
    iconst_0
    istore 3
    iconst_0
    istore 4
    aload 0
    invokevirtual ImmutableIntArray/length()I
    istore 5
    iload 1
    iload 5
    if_icmpeq __cmp_true_0
    iconst_0
    goto __cmp_end_0
__cmp_true_0:
    iconst_1
__cmp_end_0:
    istore 6
    aload 0
    invokevirtual ImmutableIntArray/length()I
    istore 7
    iload 7
    iconst_0
    if_icmpgt __cmp_true_1
    iconst_0
    goto __cmp_end_1
__cmp_true_1:
    iconst_1
__cmp_end_1:
    istore 8
    iload 6
    iload 8
    iand
    istore 9
    iload 9
    ifne __assume_ok_0
    new java/lang/AssertionError
    dup
    ldc "Assumption failed in main"
    invokespecial java/lang/AssertionError/<init>(Ljava/lang/Object;)V
    athrow
__assume_ok_0:
    aload 0
    astore 2
    iconst_0
    istore 3
while_cond_0:
    iconst_1
    ifne __assert_ok_1
    new java/lang/AssertionError
    dup
    ldc "Assertion failed in main"
    invokespecial java/lang/AssertionError/<init>(Ljava/lang/Object;)V
    athrow
__assert_ok_1:
    iload 1
    iconst_2
    idiv
    istore 10
    iload 3
    iload 10
    if_icmplt __cmp_true_2
    iconst_0
    goto __cmp_end_2
__cmp_true_2:
    iconst_1
__cmp_end_2:
    istore 11
    iload 11
    ifeq while_end_1
    aload 2
    iload 3
    invokevirtual ImmutableIntArray/get(I)I
    istore 12
    iload 12
    istore 4
    iload 1
    iconst_1
    isub
    istore 13
    iload 13
    iload 3
    isub
    istore 14
    aload 2
    iload 14
    invokevirtual ImmutableIntArray/get(I)I
    istore 15
    aload 2
    iload 3
    iload 15
    invokevirtual ImmutableIntArray/with(II)LImmutableIntArray;
    astore 16
    aload 16
    astore 2
    iload 1
    iconst_1
    isub
    istore 17
    iload 17
    iload 3
    isub
    istore 18
    aload 2
    iload 18
    iload 4
    invokevirtual ImmutableIntArray/with(II)LImmutableIntArray;
    astore 19
    aload 19
    astore 2
    iload 3
    iconst_1
    iadd
    istore 20
    iload 20
    istore 3
    goto while_cond_0
while_end_1:
    iconst_1
    ifne __assert_ok_2
    new java/lang/AssertionError
    dup
    ldc "Assertion failed in main"
    invokespecial java/lang/AssertionError/<init>(Ljava/lang/Object;)V
    athrow
__assert_ok_2:
    aload 2
    areturn
.end method

.method public static main([Ljava/lang/String;)V
    .limit stack 6
    .limit locals 4
    aload 0
    iconst_0
    aaload
    astore 1
    iconst_0
    newarray int
    invokestatic ImmutableIntArray/of([I)LImmutableIntArray;
    astore 2
    aload 1
    invokevirtual java/lang/String/trim()Ljava/lang/String;
    invokevirtual java/lang/String/length()I
    ifeq __bridge_parse_done_0
    aload 1
    ldc ","
    invokevirtual java/lang/String/split(Ljava/lang/String;)[Ljava/lang/String;
    astore 1
    iconst_0
    istore 3
__bridge_parse_loop_0:
    iload 3
    aload 1
    arraylength
    if_icmpge __bridge_parse_done_0
    aload 2
    iload 3
    aload 1
    iload 3
    aaload
    invokevirtual java/lang/String/trim()Ljava/lang/String;
    invokestatic java/lang/Integer/parseInt(Ljava/lang/String;)I
    invokevirtual ImmutableIntArray/with(II)LImmutableIntArray;
    astore 2
    iinc 3 1
    goto __bridge_parse_loop_0
__bridge_parse_done_0:
    aload 2
    aload 0
    iconst_1
    aaload
    invokestatic java/lang/Integer/parseInt(Ljava/lang/String;)I
    invokestatic reverse/main(LImmutableIntArray;I)LImmutableIntArray;
    astore 1
    getstatic java/lang/System/out Ljava/io/PrintStream;
    ldc "["
    invokevirtual java/io/PrintStream/print(Ljava/lang/String;)V
    iconst_0
    istore 2
__bridge_print_loop:
    iload 2
    aload 1
    invokevirtual ImmutableIntArray/length()I
    if_icmpge __bridge_print_done
    iload 2
    ifeq __bridge_print_elem
    getstatic java/lang/System/out Ljava/io/PrintStream;
    ldc ", "
    invokevirtual java/io/PrintStream/print(Ljava/lang/String;)V
__bridge_print_elem:
    getstatic java/lang/System/out Ljava/io/PrintStream;
    aload 1
    iload 2
    invokevirtual ImmutableIntArray/get(I)I
    invokevirtual java/io/PrintStream/print(I)V
    iinc 2 1
    goto __bridge_print_loop
__bridge_print_done:
    getstatic java/lang/System/out Ljava/io/PrintStream;
    ldc "]"
    invokevirtual java/io/PrintStream/println(Ljava/lang/String;)V
    return
.end method
